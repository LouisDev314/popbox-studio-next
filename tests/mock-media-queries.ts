import { vi } from 'vitest';

type TListener = () => void;

export function mockMediaQueries(state: { portrait?: boolean; reducedMotion?: boolean }) {
  const listeners = new Set<TListener>();
  const matchMedia = vi.fn((query: string) => ({
    get matches() {
      if (query === '(orientation: portrait)') return Boolean(state.portrait);
      if (query === '(prefers-reduced-motion: reduce)') return Boolean(state.reducedMotion);
      return false;
    },
    media: query,
    addEventListener: (_: string, listener: TListener) => listeners.add(listener),
    removeEventListener: (_: string, listener: TListener) => listeners.delete(listener),
  }));
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    rotate(portrait: boolean) {
      state.portrait = portrait;
      listeners.forEach((listener) => listener());
    },
  };
}
