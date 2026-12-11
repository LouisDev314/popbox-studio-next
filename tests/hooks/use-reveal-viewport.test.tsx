import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getRevealVariant, prefersReducedMotion, useRevealViewport } from '@/hooks/use-reveal-viewport';
import { mockMediaQueries } from '../mock-media-queries';


describe('useRevealViewport', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('chooses the portrait film for portrait viewports and the landscape film otherwise', () => {
    mockMediaQueries({ portrait: true });
    expect(getRevealVariant()).toBe('mobile');
    mockMediaQueries({ portrait: false });
    expect(getRevealVariant()).toBe('desktop');
  });

  it('falls back to the desktop film and full motion without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(getRevealVariant()).toBe('desktop');
    expect(prefersReducedMotion()).toBe(false);
  });

  it('reports reduced motion', () => {
    mockMediaQueries({ reducedMotion: true });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('follows rotation for preloading', () => {
    const media = mockMediaQueries({ portrait: false });
    const { result } = renderHook(() => useRevealViewport());
    expect(result.current).toBe('desktop');
    act(() => media.rotate(true));
    expect(result.current).toBe('mobile');
  });
});
