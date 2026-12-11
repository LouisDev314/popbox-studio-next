import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KujiRevealPlayer } from '@/components/kuji/kuji-reveal-player';
import { mockMediaQueries } from '../mock-media-queries';

describe('KujiRevealPlayer', () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('plays the landscape film on landscape viewports', () => {
    mockMediaQueries({ portrait: false });
    render(<KujiRevealPlayer onComplete={vi.fn()} />);
    const video = screen.getByTestId('kuji-reveal-video');
    expect(video).toHaveAttribute('src', '/kuji-reveal-desktop.mp4');
    expect(video).toHaveAttribute('poster', '/kuji-reveal-poster-desktop.webp');
  });

  it('keeps the film chosen at the start of the draw when the device rotates', () => {
    const media = mockMediaQueries({ portrait: true });
    const { rerender } = render(<KujiRevealPlayer onComplete={vi.fn()} />);
    expect(screen.getByTestId('kuji-reveal-video')).toHaveAttribute('src', '/kuji-reveal-mobile.mp4');
    act(() => media.rotate(false));
    rerender(<KujiRevealPlayer onComplete={vi.fn()} />);
    expect(screen.getByTestId('kuji-reveal-video')).toHaveAttribute('src', '/kuji-reveal-mobile.mp4');
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });

  it('reports start once and completes once, whatever ends playback', () => {
    mockMediaQueries({});
    const onComplete = vi.fn();
    const onStart = vi.fn();
    const onSkip = vi.fn();
    render(<KujiRevealPlayer onComplete={onComplete} onStart={onStart} onSkip={onSkip} />);
    const video = screen.getByTestId('kuji-reveal-video');
    fireEvent.playing(video);
    fireEvent.playing(video);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledWith('desktop');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    fireEvent.ended(video);
    fireEvent.error(video);
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('skipped');
  });

  it('completes on a playback error', () => {
    mockMediaQueries({});
    const onComplete = vi.fn();
    render(<KujiRevealPlayer onComplete={onComplete} />);
    fireEvent.error(screen.getByTestId('kuji-reveal-video'));
    expect(onComplete).toHaveBeenCalledWith('error');
  });

  it('never leaves the customer waiting when the film does not start', () => {
    vi.useFakeTimers();
    mockMediaQueries({});
    const onComplete = vi.fn();
    render(<KujiRevealPlayer onComplete={onComplete} />);
    act(() => vi.advanceTimersByTime(4999));
    expect(onComplete).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onComplete).toHaveBeenCalledWith('timeout');
  });

  it('caps a stalled film at the maximum duration', () => {
    vi.useFakeTimers();
    mockMediaQueries({});
    const onComplete = vi.fn();
    render(<KujiRevealPlayer onComplete={onComplete} />);
    fireEvent.playing(screen.getByTestId('kuji-reveal-video'));
    act(() => vi.advanceTimersByTime(11999));
    expect(onComplete).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('timeout');
  });

  it('goes straight to the result when autoplay is blocked', async () => {
    vi.useFakeTimers();
    mockMediaQueries({});
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValue(new DOMException('blocked', 'NotAllowedError'));
    const onComplete = vi.fn();
    render(<KujiRevealPlayer onComplete={onComplete} />);
    await act(async () => {
      await Promise.resolve();
      vi.advanceTimersByTime(150);
    });
    expect(onComplete).toHaveBeenCalledWith('blocked');
  });

  it('never completes after it unmounts', () => {
    vi.useFakeTimers();
    mockMediaQueries({});
    const onComplete = vi.fn();
    const { unmount } = render(<KujiRevealPlayer onComplete={onComplete} />);
    unmount();
    act(() => vi.advanceTimersByTime(20000));
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('plays and completes once under Strict Mode', () => {
    mockMediaQueries({});
    const onComplete = vi.fn();
    const onStart = vi.fn();
    render(
      <StrictMode>
        <KujiRevealPlayer onComplete={onComplete} onStart={onStart} />
      </StrictMode>,
    );
    const video = screen.getByTestId('kuji-reveal-video');
    fireEvent.playing(video);
    fireEvent.ended(video);
    fireEvent.ended(video);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('ended');
  });

  it('skips the film for reduced motion', () => {
    mockMediaQueries({ reducedMotion: true });
    const onComplete = vi.fn();
    render(<KujiRevealPlayer onComplete={onComplete} />);
    expect(screen.queryByTestId('kuji-reveal-video')).not.toBeInTheDocument();
    expect(onComplete).toHaveBeenCalledWith('reduced-motion');
  });
});
