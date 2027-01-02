import { useEffect, useRef } from 'react';

// Clears the fixed header, with a promo banner showing.
const RESULTS_TOP_PX = 128;
const RESULTS_BOTTOM_GAP_PX = 24;

/**
 * Places sticky results beside a filter list. The list can be far taller than the results, so short results
 * follow it down the page. Results taller than the screen stop at their last row, so every row can still be
 * scrolled to.
 */
export function useStickyResults() {
  const resultsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const results = resultsRef.current;

    if (!results) {
      return;
    }

    const placeResults = () => {
      const lowestTop = window.innerHeight - results.offsetHeight - RESULTS_BOTTOM_GAP_PX;
      results.style.top = `${Math.min(RESULTS_TOP_PX, lowestTop)}px`;
    };
    const observer = new ResizeObserver(placeResults);
    observer.observe(results);
    window.addEventListener('resize', placeResults);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', placeResults);
    };
  }, []);

  return resultsRef;
}
