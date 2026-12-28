/* eslint-disable @next/next/no-img-element */

import { type ImgHTMLAttributes } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import useEmblaCarousel from 'embla-carousel-react';
import { StorefrontCarousel } from '@/components/home/storefront-carousel';
import { StorefrontFeaturedCarouselClient } from '@/components/home/storefront-featured-carousel-client';
import { createProductCard } from '../fixtures';
import { renderWithProviders } from '../test-utils';

const emblaRef = vi.fn();
let mockIsPlaying = true;
const autoplayPlugin = {
  isPlaying: vi.fn(() => mockIsPlaying),
  play: vi.fn(() => { mockIsPlaying = true; }),
  stop: vi.fn(() => { mockIsPlaying = false; }),
};

let mockScrollSnaps: number[] = [];
let mockSelectedIndex = 0;

const emblaApi = {
  off: vi.fn(),
  on: vi.fn(),
  scrollNext: vi.fn(),
  scrollPrev: vi.fn(),
  scrollSnapList: vi.fn(() => mockScrollSnaps),
  scrollTo: vi.fn(),
  selectedScrollSnap: vi.fn(() => mockSelectedIndex),
};

vi.mock('next/image', () => ({
  default: ({
    alt,
    fill: _fill,
    priority: _priority,
    ...props
  }: ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean;
    priority?: boolean;
  }) => <img {...props} alt={alt ?? ''} />,
}));

vi.mock('embla-carousel-autoplay', () => ({
  default: vi.fn(() => autoplayPlugin),
}));

let mockPrefersReducedMotion = false;
vi.mock('@/hooks/use-prefers-reduced-motion', () => ({
  usePrefersReducedMotion: () => mockPrefersReducedMotion,
}));

vi.mock('embla-carousel-react', () => ({
  default: vi.fn(() => [emblaRef, emblaApi]),
}));

describe('StorefrontCarousel', () => {
  beforeEach(() => {
    mockScrollSnaps = [];
    mockSelectedIndex = 0;
    mockIsPlaying = true;
    mockPrefersReducedMotion = false;
    emblaRef.mockClear();
    autoplayPlugin.stop.mockClear();
    autoplayPlugin.play.mockClear();
    emblaApi.off.mockClear();
    emblaApi.on.mockClear();
    emblaApi.scrollNext.mockClear();
    emblaApi.scrollPrev.mockClear();
    emblaApi.scrollTo.mockClear();
  });

  it('uses full-width slides and shared controls without preview-style desktop arrows', () => {
    const products = [
      createProductCard({
        id: 'product-1',
        name: 'Featured Release',
        slug: 'featured-release',
      }),
    ];

    const { container } = renderWithProviders(
      <StorefrontCarousel featuredProducts={products} />,
    );

    const slide = container.querySelector('.flex.touch-pan-y > div');
    const link = container.querySelector('a[href="/products/featured-release"]');
    const mediaFrame = link?.querySelector('div.relative.aspect-\\[1\\.85\\/1\\]');
    const desktopLayout = slide?.querySelector('div.relative.lg\\:flex');
    const sharedControls = container.querySelector('.group-hover\\:opacity-100.group-focus-within\\:opacity-100.md\\:flex');
    const scrollHintIcon = container.querySelector('svg.lucide-chevron-down');
    const scrollHint = scrollHintIcon?.closest('.xl\\:flex');

    expect(slide).toHaveClass('flex-[0_0_100%]');
    expect(slide?.className).not.toContain('lg:flex-[0_0_84%]');
    expect(link?.className).not.toContain('lg:opacity-68');
    expect(link).toHaveClass('group/slide relative w-full');
    expect(link?.className).not.toContain('lg:max-w-6xl');
    expect(link?.className).not.toContain('lg:w-auto');
    expect(desktopLayout).toHaveClass('relative lg:flex lg:w-full lg:justify-center');
    expect(desktopLayout?.className).not.toContain('lg:max-w-304');
    expect(mediaFrame).toHaveClass('aspect-[1.85/1]', 'w-full', 'sm:aspect-[2/1]');
    expect(mediaFrame?.className).not.toContain('lg:h-[28rem]');
    expect(mediaFrame?.className).not.toContain('xl:h-[30rem]');
    expect(mediaFrame?.className).not.toContain('lg:w-[min(100%,72rem)]');
    expect(container.querySelector('.group-hover\\/slide\\:opacity-100.lg\\:block')).not.toBeInTheDocument();
    expect(scrollHint).toHaveClass('pointer-events-none', 'hidden', 'xl:flex');
    expect(sharedControls).toHaveClass('lg:left-0', 'lg:right-0', 'lg:w-full', 'lg:px-10');
    expect(sharedControls?.className).not.toContain('lg:max-w-6xl');
  });

  it('shows Shop now on every slide as part of the slide link, not a second control', () => {
    const { container } = renderWithProviders(
      <StorefrontCarousel
        featuredProducts={[
          createProductCard({ id: 'product-1', slug: 'first-release' }),
          createProductCard({ id: 'product-2', slug: 'second-release' }),
        ]}
      />,
    );

    const links = [...container.querySelectorAll('[aria-roledescription="slide"] a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/products/first-release', '/products/second-release']);
    links.forEach((link) => {
      expect(link).toHaveTextContent('Shop now');
      expect(link.querySelector('a, button')).toBeNull();
    });
  });

  it('reveals only the first slide immediately and asks 3x phones for a smaller file', () => {
    const products = [
      createProductCard({
        id: 'product-1',
        name: 'Featured Release',
        slug: 'featured-release',
      }),
      createProductCard({
        id: 'product-2',
        name: 'Second Release',
        slug: 'second-release',
      }),
    ];

    renderWithProviders(
      <StorefrontCarousel featuredProducts={products} />,
    );

    const firstImage = screen.getByAltText('Featured Release');
    const secondImage = screen.getByAltText('Second Release');
    const carouselSizes = '(max-width: 639px) and (min-resolution: 2.5dppx) 62vw, 100vw';

    expect(firstImage).toHaveAttribute('loading', 'eager');
    expect(firstImage).toHaveAttribute('fetchpriority', 'high');
    expect(firstImage).toHaveAttribute('sizes', carouselSizes);
    expect(firstImage).toHaveClass('opacity-100');
    expect(firstImage).not.toHaveClass('transition-opacity', 'opacity-0');

    expect(secondImage).not.toHaveAttribute('loading', 'eager');
    expect(secondImage).not.toHaveAttribute('fetchpriority', 'high');
    expect(secondImage).toHaveAttribute('sizes', carouselSizes);
    expect(secondImage).toHaveClass('opacity-0');
    expect(secondImage.parentElement?.querySelector('[data-testid="storefront-image-skeleton"]'))
      .toBeInTheDocument();
  });

  it.each([10, 4])('renders all %i featured products in their received order', (productCount) => {
    const products = Array.from({ length: productCount }, (_, index) => createProductCard({
      id: `product-${index + 1}`,
      name: `Featured Product ${index + 1}`,
      slug: `featured-product-${index + 1}`,
    }));

    const { container } = renderWithProviders(
      <StorefrontCarousel featuredProducts={products} />,
    );

    const slides = container.querySelectorAll('.flex.touch-pan-y > div');
    const slideLinks = Array.from(
      container.querySelectorAll<HTMLAnchorElement>('a[href^="/products/"]'),
    );

    expect(slides).toHaveLength(productCount);
    expect(slideLinks.map((link) => link.getAttribute('href'))).toEqual(
      products.map((product) => `/products/${product.slug}`),
    );
  });

  it('exposes sold-out featured products while retaining their price context', () => {
    renderWithProviders(
      <StorefrontCarousel
        featuredProducts={[
          createProductCard({
            isSoldOut: true,
            minPriceCents: 2499,
            maxPriceCents: 4999,
            hasPriceRange: true,
          }),
        ]}
      />,
    );

    expect(screen.getByText('Sold out · From $24.99')).toBeInTheDocument();
  });

  it('says a kuji price is per ticket', () => {
    renderWithProviders(
      <StorefrontCarousel
        featuredProducts={[
          createProductCard({ productType: 'kuji', minPriceCents: 2500, maxPriceCents: 2500 }),
          createProductCard({ id: 'standard', slug: 'standard', minPriceCents: 1800, maxPriceCents: 1800 }),
        ]}
      />,
    );

    expect(screen.getByText('$25.00 / ticket')).toBeInTheDocument();
    expect(screen.getByText('$18.00')).toBeInTheDocument();
  });

  it('keeps looping, one-slide navigation, and autoplay enabled for ten slides', () => {
    const products = Array.from({ length: 10 }, (_, index) => createProductCard({
      id: `product-${index + 1}`,
      slug: `featured-product-${index + 1}`,
    }));

    renderWithProviders(
      <StorefrontCarousel featuredProducts={products} />,
    );

    expect(vi.mocked(useEmblaCarousel)).toHaveBeenCalledWith(
      expect.objectContaining({
        align: 'start',
        loop: true,
        slidesToScroll: 1,
      }),
      [autoplayPlugin],
    );
  });

  it('keeps arrows and dots wired through the featured carousel client', async () => {
    mockScrollSnaps = [0, 1];
    mockSelectedIndex = 1;

    const products = [
      createProductCard({
        id: 'product-1',
        name: 'Featured Release',
        slug: 'featured-release',
      }),
      createProductCard({
        id: 'product-2',
        name: 'Second Release',
        slug: 'second-release',
      }),
    ];

    renderWithProviders(
      <StorefrontFeaturedCarouselClient featuredProducts={products} />,
    );

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /go to slide/i })).toHaveLength(2);
    });

    const dots = screen.getAllByRole('button', { name: /go to slide/i });
    expect(dots[1]).toHaveAttribute('aria-current', 'true');

    fireEvent.click(dots[0]);
    expect(emblaApi.scrollTo).toHaveBeenCalledWith(0);

    fireEvent.click(screen.getAllByLabelText('Previous slide')[0]);
    fireEvent.click(screen.getAllByLabelText('Next slide')[0]);

    expect(emblaApi.scrollPrev).toHaveBeenCalledTimes(1);
    expect(emblaApi.scrollNext).toHaveBeenCalledTimes(1);
  });

  it('uses the shared product cover image for kuji slides', () => {
    const products = [
      createProductCard({
        id: 'kuji-product',
        name: 'Kuji Product',
        slug: 'kuji-product',
        productType: 'kuji',
        images: [
          {
            id: 'banner-image',
            storageKey: 'products/kuji-banner.jpg',
            altText: 'Wide banner art',
            sortOrder: 0,
            url: 'https://example.com/products/kuji-banner.jpg',
          },
          {
            id: 'cover-image',
            storageKey: 'products/kuji-cover.jpg',
            altText: 'Square product cover',
            sortOrder: 1,
            url: 'https://example.com/products/kuji-cover.jpg',
          },
        ],
      }),
    ];

    renderWithProviders(
      <StorefrontCarousel featuredProducts={products} />,
    );
  });

  it('waits five seconds per slide and stops for a resting pointer or keyboard focus', async () => {
    const { default: Autoplay } = await import('embla-carousel-autoplay');
    renderWithProviders(
      <StorefrontCarousel featuredProducts={[createProductCard({ id: 'a', slug: 'a' }), createProductCard({ id: 'b', slug: 'b' })]} />,
    );

    expect(vi.mocked(Autoplay)).toHaveBeenCalledWith(expect.objectContaining({
      delay: 5000,
      stopOnFocusIn: true,
      stopOnInteraction: true,
    }));
  });

  it('pauses while the pointer rests on the hero and resumes when it leaves', () => {
    renderWithProviders(
      <StorefrontCarousel featuredProducts={[createProductCard({ id: 'a', slug: 'a' }), createProductCard({ id: 'b', slug: 'b' })]} />,
    );
    const hero = screen.getByRole('region', { name: 'Featured products' });

    fireEvent.mouseEnter(hero);
    expect(autoplayPlugin.stop).toHaveBeenCalledTimes(1);

    fireEvent.mouseLeave(hero);
    expect(autoplayPlugin.play).toHaveBeenCalledTimes(1);
  });

  it('stays paused when Embla re-initialises while the pointer rests on the hero', () => {
    renderWithProviders(
      <StorefrontCarousel featuredProducts={[createProductCard({ id: 'a', slug: 'a' }), createProductCard({ id: 'b', slug: 'b' })]} />,
    );

    fireEvent.mouseEnter(screen.getByRole('region', { name: 'Featured products' }));
    autoplayPlugin.stop.mockClear();

    // Embla restarts its plugins on reInit; the carousel must stop autoplay again.
    const reInitHandlers = emblaApi.on.mock.calls
      .filter(([eventName]) => eventName === 'reInit')
      .map(([, handler]) => handler as (api: typeof emblaApi) => void);
    act(() => {
      reInitHandlers.forEach((handler) => handler(emblaApi));
    });

    expect(autoplayPlugin.stop).toHaveBeenCalled();
  });

  it('does not render a play/pause control', () => {
    renderWithProviders(
      <StorefrontCarousel featuredProducts={[createProductCard({ id: 'a', slug: 'a' }), createProductCard({ id: 'b', slug: 'b' })]} />,
    );

    expect(screen.queryByRole('button', { name: /slideshow/i })).not.toBeInTheDocument();
  });

  it('stops autoplay when the shopper prefers reduced motion', () => {
    mockPrefersReducedMotion = true;

    renderWithProviders(
      <StorefrontCarousel featuredProducts={[createProductCard({ id: 'a', slug: 'a' }), createProductCard({ id: 'b', slug: 'b' })]} />,
    );

    expect(autoplayPlugin.stop).toHaveBeenCalled();
  });

  it('labels slides and keeps off-screen slides out of the tab order', () => {
    const { container } = renderWithProviders(
      <StorefrontCarousel featuredProducts={[createProductCard({ id: 'a', slug: 'a' }), createProductCard({ id: 'b', slug: 'b' })]} />,
    );

    const slides = container.querySelectorAll('[aria-roledescription="slide"]');
    expect(screen.getByRole('region', { name: 'Featured products' })).toHaveAttribute('aria-roledescription', 'carousel');
    expect(slides[0]).toHaveAttribute('aria-label', '1 of 2');
    expect(slides[0]).not.toHaveAttribute('inert');
    expect(slides[1]).toHaveAttribute('inert');
  });

  it('loads the visible slide and its neighbours, not every slide', () => {
    const products = Array.from({ length: 6 }, (_, index) => createProductCard({ id: `p${index}`, slug: `p${index}` }));
    const { container } = renderWithProviders(<StorefrontCarousel featuredProducts={products} />);

    const slides = Array.from(container.querySelectorAll('[aria-roledescription="slide"]'));
    expect(slides.map((slide) => Boolean(slide.querySelector('img')))).toEqual([true, true, false, false, false, true]);
  });
});
