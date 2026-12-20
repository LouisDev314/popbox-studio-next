import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useCallback, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { MobileNavOverlay } from '@/components/layout/mobile-nav-overlay';

function MobileNavHarness(props: { shouldRestoreFocus?: () => boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => setIsOpen(false), []);

  return (
    <>
      <header>
        <button type="button" id="search-trigger" onClick={() => setIsOpen(!isOpen)}>
          Toggle search
        </button>
        <button type="button">Menu</button>
      </header>
      <MobileNavOverlay
        ariaLabel="Search products"
        headerHeight={64}
        initialFocusId="search-input"
        isOpen={isOpen}
        onClose={close}
        restoreFocusId="search-trigger"
        shouldRestoreFocus={props.shouldRestoreFocus}
      >
        <input id="search-input" aria-label="Search query" />
        <button type="button" onClick={close}>Go to results</button>
      </MobileNavOverlay>
      <main><button type="button">Browse products</button></main>
    </>
  );
}

async function openOverlay(shouldRestoreFocus?: () => boolean) {
  render(<MobileNavHarness shouldRestoreFocus={shouldRestoreFocus} />);
  const trigger = screen.getByRole('button', { name: 'Toggle search' });
  fireEvent.click(trigger);
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Search query' })).toHaveFocus());
  return trigger;
}

describe('MobileNavOverlay', () => {
  it('lets visitors move focus to visible header controls and dismisses when focus reaches the page', async () => {
    await openOverlay();
    const panel = screen.getByRole('dialog', { name: 'Search products' });
    expect(panel).not.toHaveAttribute('aria-modal', 'true');
    expect(screen.queryByRole('button', { name: 'Close navigation overlay' })).not.toBeInTheDocument();

    act(() => screen.getByRole('button', { name: 'Menu' }).focus());
    expect(panel).toBeVisible();

    const pageButton = screen.getByRole('button', { name: 'Browse products' });
    act(() => pageButton.focus());
    expect(screen.queryByRole('dialog', { name: 'Search products' })).not.toBeInTheDocument();
    expect(pageButton).toHaveFocus();
  });

  it('returns focus to the trigger when Escape dismisses the panel', async () => {
    const trigger = await openOverlay();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.queryByRole('dialog', { name: 'Search products' })).not.toBeInTheDocument();
  });

  it('leaves focus alone when the panel closes because the shopper went to a new page', async () => {
    const trigger = await openOverlay(() => false);

    fireEvent.click(screen.getByRole('button', { name: 'Go to results' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Search products' })).not.toBeInTheDocument());
    await act(() => new Promise((resolve) => window.requestAnimationFrame(() => resolve(undefined))));

    expect(trigger).not.toHaveFocus();
  });

  it('wraps Tab between the header and the panel instead of escaping into the page', async () => {
    const trigger = await openOverlay();
    const lastPanelButton = screen.getByRole('button', { name: 'Go to results' });

    act(() => lastPanelButton.focus());
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(trigger).toHaveFocus();

    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(lastPanelButton).toHaveFocus();
    expect(screen.getByRole('dialog', { name: 'Search products' })).toBeVisible();
  });
});
