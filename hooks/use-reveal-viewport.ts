'use client';

import { useSyncExternalStore } from 'react';

export type TRevealVariant = 'desktop' | 'mobile';

// The reveal plays full-viewport with object-cover, so the shape of the viewport decides the cut:
// portrait screens (phones, portrait tablets) get the 9:16 film, everything else (landscape phones,
// tablets, laptops, ultrawide) gets the 16:9 film. Both films keep their action inside a centre safe area.
const PORTRAIT_QUERY = '(orientation: portrait)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function matches(query: string) {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(query).matches;
}

export function getRevealVariant(): TRevealVariant {
  return matches(PORTRAIT_QUERY) ? 'mobile' : 'desktop';
}

export function prefersReducedMotion() {
  return matches(REDUCED_MOTION_QUERY);
}

function subscribe(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }

  const query = window.matchMedia(PORTRAIT_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/**
 * Live reveal variant for preloading. Returns null during server rendering and hydration so the
 * markup never differs between server and client. The player itself reads the variant once per draw
 * (see KujiRevealPlayer) so a resize or rotation can never restart a running reveal.
 */
export function useRevealViewport(): TRevealVariant | null {
  return useSyncExternalStore(subscribe, getRevealVariant, () => null);
}
