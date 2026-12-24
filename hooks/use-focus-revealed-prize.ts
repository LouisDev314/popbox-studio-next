'use client';

import { useCallback, useEffect, useRef } from 'react';

/**
 * Moves focus to a prize once it is on the page. The ticket that had focus is gone by then,
 * so without this, keyboard and screen reader users would be sent back to the top of the page.
 */
export function useFocusRevealedPrize() {
  const resultIdRef = useRef<string | null>(null);

  // Runs after every render on purpose: the prize shows up in whichever render brings its result.
  useEffect(() => {
    if (!resultIdRef.current) return;
    const prize = document.getElementById(`prize-result-${resultIdRef.current}`);
    if (!prize) return;
    resultIdRef.current = null;
    prize.focus();
  });

  return useCallback((resultId: string | null) => {
    resultIdRef.current = resultId;
  }, []);
}
