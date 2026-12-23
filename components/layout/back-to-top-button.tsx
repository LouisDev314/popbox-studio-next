'use client';

import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion';
import { cn } from '@/lib/utils';

const MAIN_CONTENT_ID = 'main-content';

/**
 * Floating "Back to top" control. It appears once the shopper is about a screen down the page,
 * returns them to the top, and moves focus to the start of the page content for keyboard users.
 */
export function BackToTopButton() {
  const [isVisible, setIsVisible] = useState(false);
  const prefersReducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    let animationFrame: number | null = null;

    const updateVisibility = () => {
      animationFrame = null;
      setIsVisible(window.scrollY > window.innerHeight);
    };

    const handleScroll = () => {
      if (animationFrame === null) {
        animationFrame = window.requestAnimationFrame(updateVisibility);
      }
    };

    // Covers a page restored mid-scroll (back/forward, reload).
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);

      if (animationFrame !== null) {
        window.cancelAnimationFrame(animationFrame);
      }
    };
  }, []);

  const handleClick = () => {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    document.getElementById(MAIN_CONTENT_ID)?.focus({ preventScroll: true });
  };

  return (
    <button
      type="button"
      aria-label="Back to top"
      onClick={handleClick}
      // Hidden near the top of the page: out of sight, the tab order and the accessibility tree.
      inert={!isVisible}
      aria-hidden={!isVisible || undefined}
      className={cn(
        'fixed right-4 z-30 flex size-11 cursor-pointer items-center justify-center rounded-full border border-border/70 bg-background/90 text-foreground shadow-[0_12px_30px_-14px_hsl(var(--foreground)/0.35)] backdrop-blur-sm transition-[opacity,translate,background-color] duration-300 ease-out hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none sm:right-6',
        // Clears the phone and tablet Add to Cart bar when that is showing (see --sticky-cta-height in globals.css).
        'bottom-[calc(env(safe-area-inset-bottom,0px)+1rem+var(--sticky-cta-height,0px))] sm:bottom-[calc(1.5rem+var(--sticky-cta-height,0px))]',
        isVisible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0',
      )}
      data-testid="back-to-top"
    >
      <ArrowUp aria-hidden="true" className="size-4" />
    </button>
  );
}
