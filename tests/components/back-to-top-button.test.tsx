import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackToTopButton } from '@/components/layout/back-to-top-button';

let mockPrefersReducedMotion = false;
vi.mock('@/hooks/use-prefers-reduced-motion', () => ({
  usePrefersReducedMotion: () => mockPrefersReducedMotion,
}));

function setScrollY(value: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value });
}

let pendingFrames: FrameRequestCallback[] = [];

function flushFrames() {
  const frames = pendingFrames;
  pendingFrames = [];
  frames.forEach((callback) => callback(0));
}

function scrollTo(value: number) {
  setScrollY(value);
  act(() => {
    window.dispatchEvent(new Event('scroll'));
    flushFrames();
  });
}

describe('BackToTopButton', () => {
  beforeEach(() => {
    mockPrefersReducedMotion = false;
    setScrollY(0);
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    // Queue frames like a browser does; scrollTo() flushes them.
    pendingFrames = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback: FrameRequestCallback) => {
      pendingFrames.push(callback);
      return pendingFrames.length;
    });
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stays hidden and out of the tab order near the top of the page', () => {
    render(<BackToTopButton />);

    const button = screen.getByTestId('back-to-top');
    expect(button).toHaveAttribute('inert');
    expect(button).toHaveAttribute('aria-hidden', 'true');
    expect(button).toHaveClass('opacity-0', 'pointer-events-none');
  });

  it('appears once the shopper is more than a screen down the page', () => {
    render(<BackToTopButton />);

    scrollTo(1200);

    const button = screen.getByRole('button', { name: 'Back to top' });
    expect(button).not.toHaveAttribute('inert');
    expect(button).toHaveClass('opacity-100');

    scrollTo(100);
    expect(screen.getByTestId('back-to-top')).toHaveAttribute('inert');
  });

  it('scrolls smoothly to the top and moves focus to the page content', () => {
    render(
      <>
        <main id="main-content" tabIndex={-1} />
        <BackToTopButton />
      </>,
    );
    scrollTo(1600);

    fireEvent.click(screen.getByRole('button', { name: 'Back to top' }));

    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(document.getElementById('main-content')).toHaveFocus();
  });

  it('jumps without animation for shoppers who prefer reduced motion', () => {
    mockPrefersReducedMotion = true;
    render(<BackToTopButton />);
    scrollTo(1600);

    fireEvent.click(screen.getByRole('button', { name: 'Back to top' }));

    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
  });
});
