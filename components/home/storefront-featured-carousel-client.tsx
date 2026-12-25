'use client';

import { useState } from 'react';
import {
  StorefrontCarousel,
  type IStorefrontCarouselState,
} from '@/components/home/storefront-carousel';
import { StorefrontCarouselDots } from '@/components/home/storefront-carousel-dots';
import type { IProductCard } from '@/interfaces/product';

interface IStorefrontFeaturedCarouselClientProps {
  featuredProducts: IProductCard[];
}

export function StorefrontFeaturedCarouselClient(props: IStorefrontFeaturedCarouselClientProps) {
  const [carouselState, setCarouselState] = useState<IStorefrontCarouselState | null>(null);

  if (props.featuredProducts.length === 0) {
    return null;
  }

  return (
    <section>
      <StorefrontCarousel
        featuredProducts={props.featuredProducts}
        onStateChange={setCarouselState}
      />

      <StorefrontCarouselDots
        className="mt-1 md:mt-2"
        selectedIndex={carouselState?.selectedIndex ?? 0}
        // One dot per product from the first render, so they don't push the page down when the carousel starts.
        scrollSnaps={carouselState?.scrollSnaps.length ? carouselState.scrollSnaps : props.featuredProducts.map((_, index) => index)}
        onDotClick={(index) => {
          carouselState?.scrollTo(index);
        }}
      />
    </section>
  );
}
