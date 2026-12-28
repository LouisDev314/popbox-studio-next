'use client';

import { type ComponentProps, type MouseEvent, type RefObject, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { QuantityStepper } from '@/components/ui/quantity-stepper';

interface IStickyAddToCartBarProps {
  // The in-page button this stands in for.
  anchorRef: RefObject<HTMLElement | null>;
  isAvailable: boolean;
  isBusy: boolean;
  label: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  // The same props as the in-page stepper, so both always show one quantity.
  stepper: ComponentProps<typeof QuantityStepper>;
}

/** Phones and tablets: keeps Add to Cart within reach once the in-page button has scrolled off the top. */
export function StickyAddToCartBar(props: IStickyAddToCartBarProps) {
  const { anchorRef } = props;
  const [isAnchorAbove, setIsAnchorAbove] = useState(false);

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    // The area reaches far below the screen, so leaving it can only mean the button went off the top.
    const observer = new IntersectionObserver(
      ([entry]) => setIsAnchorAbove(!entry.isIntersecting),
      { rootMargin: '0px 0px 100000px 0px' },
    );
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [anchorRef]);

  if (!isAnchorAbove || (!props.isAvailable && !props.isBusy)) {
    return null;
  }

  // Rendered at the end of the page: inside the product column, later content would paint over it.
  return createPortal(
    <div
      data-sticky-cta=""
      data-testid="sticky-add-to-cart"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border/60 bg-background/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] backdrop-blur-sm animate-in fade-in-0 slide-in-from-bottom-4 duration-200 motion-reduce:animate-none sm:px-6 lg:hidden"
    >
      <div className="@container mx-auto flex max-w-2xl items-center gap-3">
        {/* At very large text sizes only the button fits; the in-page stepper still sets the quantity. */}
        <QuantityStepper {...props.stepper} className="hidden h-12 shrink-0 @min-[16rem]:inline-flex" />
        <Button
          type="button"
          size="lg"
          className="h-12 min-w-0 flex-1 rounded-xl px-3 text-base leading-tight font-semibold whitespace-normal aria-disabled:pointer-events-none aria-disabled:opacity-50"
          aria-disabled={!props.isAvailable || props.isBusy}
          onClick={props.onClick}
        >
          {props.label}
        </Button>
      </div>
    </div>,
    document.body,
  );
}
