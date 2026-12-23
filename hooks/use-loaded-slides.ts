'use client';

import { useEffect, useState } from 'react';
import type { EmblaCarouselType } from 'embla-carousel';

/**
 * Which carousel slides may load their image. The server renders only the first visible one, so it
 * never competes for bandwidth; the slides next to it follow once the carousel is running.
 */
export function useLoadedSlides(
  emblaApi: EmblaCarouselType | undefined,
  slideCount: number,
  initialIndex = 0,
) {
  const [loadedSlides, setLoadedSlides] = useState<ReadonlySet<number>>(() => new Set([initialIndex]));

  useEffect(() => {
    if (!emblaApi || slideCount === 0) {
      return undefined;
    }

    const loadAroundSelected = () => {
      const selected = emblaApi.selectedScrollSnap();
      const nearby = [selected, (selected + 1) % slideCount, (selected - 1 + slideCount) % slideCount];

      setLoadedSlides((current) => (
        nearby.every((index) => current.has(index)) ? current : new Set([...current, ...nearby])
      ));
    };

    loadAroundSelected();
    emblaApi.on('select', loadAroundSelected);

    return () => {
      emblaApi.off('select', loadAroundSelected);
    };
  }, [emblaApi, slideCount]);

  return loadedSlides;
}
