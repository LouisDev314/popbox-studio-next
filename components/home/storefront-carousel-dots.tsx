'use client';

import { cn } from '@/lib/utils';

interface IStorefrontCarouselDotsProps {
  selectedIndex: number;
  scrollSnaps: number[];
  onDotClick: (index: number) => void;
  className?: string;
}

export function StorefrontCarouselDots(props: IStorefrontCarouselDotsProps) {
  const { selectedIndex, scrollSnaps, onDotClick, className } = props;

  if (scrollSnaps.length <= 1) {
    return null;
  }

  return (
    <div className={cn('flex flex-wrap justify-center', className)}>
      {scrollSnaps.map((_, index) => (
        // The visible pill stays small; the button around it gives a 24px target (WCAG 2.5.8).
        <button
          key={index}
          type="button"
          className="group/dot flex h-6 min-w-6 cursor-pointer items-center justify-center rounded-full px-0.75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onDotClick(index)}
          aria-label={`Go to slide ${index + 1}`}
          aria-current={index === selectedIndex}
        >
          <span
            aria-hidden="true"
            className={cn(
              'block rounded-full transition-all duration-300',
              index === selectedIndex
                ? 'h-1.5 w-6 bg-primary'
                : 'h-1.5 w-1.5 bg-primary/35 group-hover/dot:bg-primary/55',
            )}
          />
        </button>
      ))}
    </div>
  );
}
