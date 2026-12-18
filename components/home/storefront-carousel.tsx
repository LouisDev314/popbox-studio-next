'use client';

import useEmblaCarousel from 'embla-carousel-react';
import Autoplay from 'embla-carousel-autoplay';
import type { EmblaCarouselType } from 'embla-carousel';
import Link from 'next/link';
import { ChevronDown, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { StorefrontImage } from '@/components/ui/storefront-image';
import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion';
import { cn } from '@/lib/utils';
import { IProductCard } from '@/interfaces/product';
import { getProductPricePresentation } from '@/utils/product-pricing';

interface IStorefrontCarouselProps {
  featuredProducts: IProductCard[];
  className?: string;
  onStateChange?: (state: IStorefrontCarouselState) => void;
}

export interface IStorefrontCarouselState {
  selectedIndex: number;
  scrollSnaps: number[];
  scrollTo: (index: number) => void;
  scrollPrev: () => void;
  scrollNext: () => void;
}

function getCarouselEyebrowLabel(product: IProductCard) {
  if (product.productType === 'kuji') {
    return 'Ichiban Kuji';
  }

  return product.collections[0]?.name ?? 'PopBox Studio Pick';
}

// Long enough to read a title and price before the slide moves on.
const AUTOPLAY_DELAY_MS = 6000;

function areNumberArraysEqual(first: number[], second: number[]) {
  if (first.length !== second.length) {
    return false;
  }

  return first.every((value, index) => value === second[index]);
}

export function StorefrontCarousel(props: IStorefrontCarouselProps) {
  const { featuredProducts, className, onStateChange } = props;

  const autoplay = useRef(
    Autoplay({
      delay: AUTOPLAY_DELAY_MS,
      stopOnInteraction: true,
      // Keyboard focus inside the hero means someone is reading; the Play button resumes it.
      stopOnFocusIn: true,
    }),
  );
  // The plugin's own stopOnMouseEnter never resumes while stopOnInteraction is on, so hover is handled here:
  // a resting pointer pauses, leaving resumes, and the button keeps showing the shopper's own choice.
  const isPausedByHoverRef = useRef(false);
  // What the shopper last chose with the button; null until they press it.
  const shopperChoiceRef = useRef<'pause' | 'play' | null>(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  // Assume playing so server and client render the same label; the autoplay events correct it.
  const [isAutoplaying, setIsAutoplaying] = useState(true);
  const lastReportedState = useRef<IStorefrontCarouselState | null>(null);
  const emblaOptions = useMemo(
    () => ({
      loop: true,
      align: 'start' as const,
      slidesToScroll: 1,
    }),
    [],
  );
  const emblaPlugins = useMemo(() => [autoplay.current], []);

  const [emblaRef, emblaApi] = useEmblaCarousel(emblaOptions, emblaPlugins);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [scrollSnaps, setScrollSnaps] = useState<number[]>([]);

  const syncAutoplay = useCallback(() => {
    setIsAutoplaying(autoplay.current.isPlaying() || isPausedByHoverRef.current);
  }, []);

  const toggleAutoplay = useCallback(() => {
    if (isPausedByHoverRef.current) {
      // Paused only because the pointer is over the hero: pressing Pause makes that the shopper's choice.
      isPausedByHoverRef.current = false;
      shopperChoiceRef.current = 'pause';
      syncAutoplay();
    } else if (autoplay.current.isPlaying()) {
      shopperChoiceRef.current = 'pause';
      autoplay.current.stop();
    } else {
      shopperChoiceRef.current = 'play';
      autoplay.current.play();
    }
  }, [syncAutoplay]);

  const pauseForHover = useCallback(() => {
    if (autoplay.current.isPlaying()) {
      isPausedByHoverRef.current = true;
      autoplay.current.stop();
    }
  }, []);

  const resumeAfterHover = useCallback(() => {
    if (isPausedByHoverRef.current) {
      isPausedByHoverRef.current = false;
      autoplay.current.play();
    }
  }, []);

  const scrollPrev = useCallback(() => {
    autoplay.current.stop();
    emblaApi?.scrollPrev();
  }, [emblaApi]);

  const scrollNext = useCallback(() => {
    autoplay.current.stop();
    emblaApi?.scrollNext();
  }, [emblaApi]);

  const scrollTo = useCallback(
    (index: number) => {
      autoplay.current.stop();
      emblaApi?.scrollTo(index);
    },
    [emblaApi],
  );

  const syncScrollSnaps = useCallback((api: EmblaCarouselType) => {
    const nextScrollSnaps = api.scrollSnapList();

    setScrollSnaps((currentScrollSnaps) =>
      areNumberArraysEqual(currentScrollSnaps, nextScrollSnaps)
        ? currentScrollSnaps
        : nextScrollSnaps,
    );
  }, []);

  const syncSelectedIndex = useCallback((api: EmblaCarouselType) => {
    const nextSelectedIndex = api.selectedScrollSnap();

    setSelectedIndex((currentSelectedIndex) =>
      currentSelectedIndex === nextSelectedIndex ? currentSelectedIndex : nextSelectedIndex,
    );
  }, []);

  useEffect(() => {
    if (!emblaApi) {
      return;
    }

    syncScrollSnaps(emblaApi);
    syncSelectedIndex(emblaApi);

    emblaApi.on('reInit', syncScrollSnaps);
    emblaApi.on('reInit', syncSelectedIndex);
    emblaApi.on('select', syncSelectedIndex);

    return () => {
      emblaApi.off('reInit', syncScrollSnaps);
      emblaApi.off('reInit', syncSelectedIndex);
      emblaApi.off('select', syncSelectedIndex);
    };
  }, [emblaApi, syncScrollSnaps, syncSelectedIndex]);

  useEffect(() => {
    if (!emblaApi) {
      return;
    }

    syncAutoplay();
    emblaApi.on('autoplay:play', syncAutoplay);
    emblaApi.on('autoplay:stop', syncAutoplay);

    return () => {
      emblaApi.off('autoplay:play', syncAutoplay);
      emblaApi.off('autoplay:stop', syncAutoplay);
    };
  }, [emblaApi, syncAutoplay]);

  useEffect(() => {
    if (!emblaApi) {
      return;
    }

    // The slideshow never starts by itself for people who asked for less motion; the play button still works.
    if (prefersReducedMotion) {
      isPausedByHoverRef.current = false;
      autoplay.current.stop();
    }

    // Embla re-runs its plugins on reInit (a resize, a rotation), which would quietly restart autoplay.
    const keepPausedAfterReInit = () => {
      const shouldStayStill = shopperChoiceRef.current === 'pause'
        || isPausedByHoverRef.current
        || (prefersReducedMotion && shopperChoiceRef.current !== 'play');

      if (shouldStayStill) {
        autoplay.current.stop();
      }
    };

    emblaApi.on('reInit', keepPausedAfterReInit);
    return () => {
      emblaApi.off('reInit', keepPausedAfterReInit);
    };
  }, [emblaApi, prefersReducedMotion]);

  useEffect(() => {
    if (!onStateChange) {
      return;
    }

    const nextState = {
      selectedIndex,
      scrollSnaps,
      scrollTo,
      scrollPrev,
      scrollNext,
    };
    const previousState = lastReportedState.current;

    if (
      previousState &&
      previousState.selectedIndex === nextState.selectedIndex &&
      previousState.scrollTo === nextState.scrollTo &&
      previousState.scrollPrev === nextState.scrollPrev &&
      previousState.scrollNext === nextState.scrollNext &&
      areNumberArraysEqual(previousState.scrollSnaps, nextState.scrollSnaps)
    ) {
      return;
    }

    lastReportedState.current = nextState;
    onStateChange(nextState);
  }, [onStateChange, scrollNext, scrollPrev, scrollSnaps, scrollTo, selectedIndex]);

  if (!featuredProducts || featuredProducts.length === 0) {
    return null;
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured products"
      onMouseEnter={pauseForHover}
      onMouseLeave={resumeAfterHover}
      className={cn(
        'group relative overflow-hidden bg-background',
        className,
      )}
    >
      <div className="w-full overflow-hidden" ref={emblaRef}>
        <div className="flex touch-pan-y">
          {featuredProducts.map((product, index) => {
            const isFirstSlide = index === 0;
            const pricePresentation = getProductPricePresentation(product);

            return (
              <div
                key={product.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`${index + 1} of ${featuredProducts.length}`}
                // Off-screen slides stay out of the tab order and the accessibility tree.
                inert={index !== selectedIndex}
                className="relative min-w-0 flex-[0_0_100%]"
              >
                <div className="relative lg:flex lg:w-full lg:justify-center">
                  <Link
                    href={`/products/${product.slug}`}
                    className="group/slide relative block w-full"
                    onClick={() => autoplay.current.stop()}
                  >
                    <div className="relative aspect-[1.85/1] w-full overflow-hidden sm:aspect-[2/1]">
                      <div className="absolute inset-0">
                        <StorefrontImage
                          src={product.images?.[0]?.url}
                          alt={product.images?.[0]?.altText ?? product.name}
                          label={product.name}
                          priority={isFirstSlide}
                          loading={isFirstSlide ? 'eager' : undefined}
                          fetchPriority={isFirstSlide ? 'high' : undefined}
                          revealImmediately={isFirstSlide}
                          sizes="100vw"
                          className="h-full w-full bg-[radial-gradient(circle_at_20%_0%,rgba(239,158,191,0.2),transparent_34%),linear-gradient(160deg,#1c1016_0%,#32202a_54%,#130d10_100%)] lg:bg-none"
                          imageClassName="object-cover object-center transition-transform duration-700 ease-out group-hover/slide:scale-[1.02]"
                          fallbackClassName="border-white/15 bg-white/10 text-white/82 shadow-none backdrop-blur-sm"
                        />
                      </div>
                      <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/28 via-45% to-transparent" />
                      <div className="absolute inset-x-0 bottom-0 px-4 pb-4 pt-16 text-white sm:px-7 sm:pb-6 sm:pt-20 lg:px-10 lg:pb-9 lg:pt-20 xl:px-12 xl:pb-10">
                        <div className="min-w-0 pr-12 sm:pr-14 xl:max-w-2xl">
                          <p className="mb-2 text-[10px] font-semibold tracking-[0.28em] text-white/72 uppercase sm:mb-3 sm:text-xs">
                            {getCarouselEyebrowLabel(product)}
                          </p>
                          <p className="line-clamp-2 text-2xl leading-[0.98] font-semibold tracking-[-0.03em] sm:text-3xl md:text-4xl">
                            {product.name}
                          </p>
                          <p className="mt-1.5 text-sm font-medium text-white/78 sm:mt-2 sm:text-base">
                            {pricePresentation.availabilityLabel
                              ? [
                                pricePresentation.availabilityLabel,
                                pricePresentation.priceLabel,
                              ].filter(Boolean).join(' · ')
                              : pricePresentation.priceLabel}
                          </p>
                        </div>
                      </div>

                    </div>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-12 z-20 hidden justify-center xl:flex"
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/12 text-white/85 shadow-[0_16px_40px_-28px_rgba(15,23,42,0.8)] backdrop-blur-sm motion-safe:animate-bounce motion-reduce:animate-none">
          <ChevronDown className="h-5 w-5" />
        </div>
      </div>

      {featuredProducts.length > 1 ? (
        <button
          type="button"
          onClick={toggleAutoplay}
          aria-label={isAutoplaying ? 'Pause slideshow' : 'Play slideshow'}
          className="absolute right-3 bottom-3 z-30 flex size-9 cursor-pointer items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-sm transition-colors hover:bg-black/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black/40 sm:right-5 sm:bottom-5 lg:right-8 lg:bottom-8"
        >
          {isAutoplaying ? <Pause aria-hidden="true" className="size-4" /> : <Play aria-hidden="true" className="size-4 translate-x-px" />}
        </button>
      ) : null}

      <div className="pointer-events-none absolute inset-y-0 left-4 right-4 z-20 hidden items-center justify-between opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-within:opacity-100 md:flex lg:left-0 lg:right-0 lg:w-full lg:px-10">
        <Button
          variant="outline"
          size="icon"
          className="pointer-events-auto h-12 w-12 rounded-full border-border bg-white text-foreground shadow-sm transition-transform hover:scale-105 hover:bg-muted"
          onClick={scrollPrev}
          aria-label="Previous slide"
        >
          <ChevronLeft className="h-6 w-6" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="pointer-events-auto h-12 w-12 rounded-full border-border bg-white text-foreground shadow-sm transition-transform hover:scale-105 hover:bg-muted"
          onClick={scrollNext}
          aria-label="Next slide"
        >
          <ChevronRight className="h-6 w-6" />
        </Button>
      </div>

    </section>
  );
}
