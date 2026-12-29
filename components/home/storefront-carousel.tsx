'use client';

import useEmblaCarousel from 'embla-carousel-react';
import Autoplay from 'embla-carousel-autoplay';
import type { EmblaCarouselType } from 'embla-carousel';
import Link from 'next/link';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { StorefrontImage } from '@/components/ui/storefront-image';
import { useLoadedSlides } from '@/hooks/use-loaded-slides';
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

const AUTOPLAY_DELAY_MS = 5000;
// The hero fills a phone's width. 3x screens ask for 62vw, which picks the 828px file instead of the 1280px one.
const SLIDE_IMAGE_SIZES = '(max-width: 639px) and (min-resolution: 2.5dppx) 62vw, 100vw';
const SLIDE_BACKDROP_CLASS_NAME =
  'h-full w-full bg-[radial-gradient(circle_at_20%_0%,rgba(239,158,191,0.2),transparent_34%),linear-gradient(160deg,#1c1016_0%,#32202a_54%,#130d10_100%)]';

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
      // Keyboard focus inside the hero means someone is reading, so the slideshow stays put.
      stopOnFocusIn: true,
    }),
  );
  // The plugin's own stopOnMouseEnter never resumes while stopOnInteraction is on, so hover is handled here:
  // a resting pointer pauses and leaving resumes.
  const isPausedByHoverRef = useRef(false);
  const prefersReducedMotion = usePrefersReducedMotion();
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

  const loadedSlides = useLoadedSlides(emblaApi, featuredProducts.length);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [scrollSnaps, setScrollSnaps] = useState<number[]>([]);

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

    // The slideshow never moves by itself for people who asked for less motion.
    if (prefersReducedMotion) {
      isPausedByHoverRef.current = false;
      autoplay.current.stop();
    }

    // Embla re-runs its plugins on reInit (a resize, a rotation), which would quietly restart autoplay.
    const keepPausedAfterReInit = () => {
      if (isPausedByHoverRef.current || prefersReducedMotion) {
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
                <div className="relative h-full lg:flex lg:w-full lg:justify-center">
                  <Link
                    href={`/products/${product.slug}`}
                    className="group/slide relative flex h-full w-full flex-col focus-visible:outline-none"
                    onClick={() => autoplay.current.stop()}
                  >
                    {/* Clipped, not hidden: that lets the slide grow when enlarged text needs more room. */}
                    <div className="relative flex aspect-[1.85/1] w-full shrink-0 grow flex-col justify-end overflow-clip sm:aspect-[2/1]">
                      <div className="absolute inset-0">
                        {loadedSlides.has(index) ? (
                          <StorefrontImage
                            src={product.images?.[0]?.url}
                            alt={product.images?.[0]?.altText ?? product.name}
                            label={product.name}
                            priority={isFirstSlide}
                            loading={isFirstSlide ? 'eager' : undefined}
                            revealImmediately={isFirstSlide}
                            sizes={SLIDE_IMAGE_SIZES}
                            className={cn(SLIDE_BACKDROP_CLASS_NAME, 'lg:bg-none')}
                            imageClassName="object-cover object-center transition-transform duration-700 ease-out group-hover/slide:scale-[1.02]"
                            fallbackClassName="border-white/15 bg-white/10 text-white/82 shadow-none backdrop-blur-sm"
                          />
                        ) : (
                          <div className={SLIDE_BACKDROP_CLASS_NAME} />
                        )}
                      </div>
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 via-40% to-transparent lg:from-black/88 lg:via-black/28 lg:via-45%" />
                      {/* The extra shade is as tall as the text, so it stays readable on bright photos. */}
                      <div className="relative isolate px-4 pb-3 text-white before:absolute before:inset-x-0 before:-top-4 before:bottom-0 before:-z-10 before:bg-gradient-to-t before:from-black/45 before:via-black/45 before:via-70% before:to-transparent sm:px-7 sm:pb-4 lg:before:-top-6 lg:px-10 lg:pb-9 xl:px-12 xl:pb-10">
                        <div className="min-w-0 xl:max-w-2xl">
                          <p className="mb-1 text-[10px] font-semibold tracking-[0.2em] text-white uppercase sm:text-xs lg:mb-3 lg:text-xs lg:tracking-[0.28em]">
                            {getCarouselEyebrowLabel(product)}
                          </p>
                          <p className="-mb-[0.15em] line-clamp-2 pb-[0.15em] text-base leading-tight font-semibold tracking-[-0.02em] sm:text-2xl lg:mr-14 lg:text-4xl lg:leading-[0.98] lg:tracking-[-0.03em]">
                            {product.name}
                          </p>
                          {/* Beside the price on phones and tablets, where the slide is short; under it on desktop. */}
                          <div className="mt-1 flex items-center justify-between gap-3 lg:mt-2 lg:flex-col lg:items-start lg:gap-4">
                            <p className="text-xs font-medium text-white/78 sm:text-base">
                              {pricePresentation.availabilityLabel
                                ? [
                                  pricePresentation.availabilityLabel,
                                  pricePresentation.priceLabel,
                                ].filter(Boolean).join(' · ')
                                : pricePresentation.priceLabel}
                              {product.productType === 'kuji' && pricePresentation.priceLabel ? ' / ticket' : null}
                            </p>
                            {/* The whole slide is the link, so this only looks like a button. */}
                            <span className="inline-flex h-8 shrink-0 items-center rounded-full bg-white px-3.5 text-xs font-semibold text-foreground transition-colors duration-150 group-hover/slide:bg-primary sm:h-10 sm:px-5 sm:text-base lg:h-11 lg:px-6">
                              Shop now
                            </span>
                          </div>
                        </div>
                      </div>
                      {/* Drawn inside the slide: the carousel would crop an outline around it. */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 group-focus-visible/slide:shadow-[inset_0_0_0_4px_hsl(var(--ring)),inset_0_0_0_6px_#fff]"
                      />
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
