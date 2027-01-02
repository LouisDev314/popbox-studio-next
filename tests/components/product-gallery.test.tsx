/* eslint-disable @next/next/no-img-element */

import { forwardRef, type ImgHTMLAttributes } from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import useEmblaCarousel from 'embla-carousel-react';
import { ProductGallery } from '@/components/product/product-gallery';
import type { IProduct } from '@/interfaces/product';
import { createProductCard } from '../fixtures';
import { renderWithProviders } from '../test-utils';

vi.mock('next/image', () => ({
  default: forwardRef<HTMLImageElement, ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean;
    priority?: boolean;
  }>(function MockNextImage({
    alt,
    fill: _fill,
    priority,
    ...props
  }, ref) {
    return (
      <img
        ref={ref}
        {...props}
        alt={alt ?? ''}
        data-next-image="true"
        data-priority={priority ? 'true' : undefined}
      />
    );
  }),
}));

const emblaApi = {
  off: vi.fn(),
  on: vi.fn(),
  scrollTo: vi.fn(),
  selectedScrollSnap: vi.fn(() => 0),
};

// Without an API the carousel is still starting, which is what the server-rendered page looks like.
vi.mock('embla-carousel-react', () => ({ default: vi.fn(() => [vi.fn(), undefined]) }));

function createProduct(overrides: Partial<IProduct> = {}): IProduct {
  const productCard = createProductCard(overrides);

  return {
    ...productCard,
    createdAt: overrides.createdAt ?? '2026-01-01T00:00:00.000Z',
    kujiPrizes: overrides.kujiPrizes ?? [],
    sku: overrides.sku ?? 'SKU-001',
    tags: overrides.tags ?? [],
    updatedAt: overrides.updatedAt ?? '2026-01-01T00:00:00.000Z',
  };
}

describe('ProductGallery', () => {
  it('shows layout-stable image skeletons for the main image and thumbnails until images load', () => {
    const { container } = renderWithProviders(
      <ProductGallery
        priority
        product={createProduct({
          images: [
            {
              id: 'primary-image',
              storageKey: 'products/standard-primary.jpg',
              altText: 'Primary image',
              sortOrder: 0,
              url: 'https://example.com/products/standard-primary.jpg',
            },
            {
              id: 'secondary-image',
              storageKey: 'products/standard-secondary.jpg',
              altText: 'Secondary image',
              sortOrder: 2,
              url: 'https://example.com/products/standard-secondary.jpg',
            },
          ],
        })}
      />,
    );

    const mainFrame = container.querySelector('.relative.aspect-square.w-full');
    const firstThumbnail = screen.getByRole('button', { name: 'View image 1 of 2' });

    expect(mainFrame).not.toBeNull();
    expect(within(mainFrame as HTMLElement).getByAltText('Primary image')).toHaveAttribute('data-priority', 'true');
    expect(within(firstThumbnail).getByAltText('Primary image')).not.toHaveAttribute('data-priority');
    expect(within(mainFrame as HTMLElement).getByTestId('storefront-image-skeleton')).toHaveClass(
      'absolute',
      'inset-0',
      'h-full',
      'w-full',
    );
    expect(within(firstThumbnail).getByTestId('storefront-image-skeleton')).toHaveClass(
      'absolute',
      'inset-0',
      'h-full',
      'w-full',
    );

    fireEvent.load(within(mainFrame as HTMLElement).getByAltText('Primary image'));
    fireEvent.load(within(firstThumbnail).getByAltText('Primary image'));

    expect(within(mainFrame as HTMLElement).queryByTestId('storefront-image-skeleton')).not.toBeInTheDocument();
    expect(within(firstThumbnail).queryByTestId('storefront-image-skeleton')).not.toBeInTheDocument();
  });

  it('starts kuji products on the second sorted image and keeps thumbnails usable', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(
      <ProductGallery
        product={createProduct({
          productType: 'kuji',
          images: [
            {
              id: 'cover-image',
              storageKey: 'products/kuji-cover.jpg',
              altText: 'Square cover',
              sortOrder: 1,
              url: 'https://example.com/products/kuji-cover.jpg',
            },
            {
              id: 'banner-image',
              storageKey: 'products/kuji-banner.jpg',
              altText: 'Wide banner',
              sortOrder: 0,
              url: 'https://example.com/products/kuji-banner.jpg',
            },
          ],
        })}
      />,
    );

    const mainFrame = container.querySelector('.relative.aspect-square.w-full');

    expect(mainFrame).not.toBeNull();
    expect(within(mainFrame as HTMLElement).getByAltText('Square cover')).toHaveAttribute('src', 'https://example.com/products/kuji-cover.jpg');
    expect(screen.getByText('2 / 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View image 1 of 2' }));

    expect(within(mainFrame as HTMLElement).getByAltText('Wide banner')).toHaveAttribute('src', 'https://example.com/products/kuji-banner.jpg');
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
  });

  it('starts standard products on the first sorted image', () => {
    const { container } = renderWithProviders(
      <ProductGallery
        product={createProduct({
          images: [
            {
              id: 'secondary-image',
              storageKey: 'products/standard-secondary.jpg',
              altText: 'Secondary image',
              sortOrder: 2,
              url: 'https://example.com/products/standard-secondary.jpg',
            },
            {
              id: 'primary-image',
              storageKey: 'products/standard-primary.jpg',
              altText: 'Primary image',
              sortOrder: 0,
              url: 'https://example.com/products/standard-primary.jpg',
            },
          ],
        })}
      />,
    );

    const mainFrame = container.querySelector('.relative.aspect-square.w-full');

    expect(mainFrame).not.toBeNull();
    expect(within(mainFrame as HTMLElement).getByAltText('Primary image')).toHaveAttribute('src', 'https://example.com/products/standard-primary.jpg');
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
  });

  it('loads only the opening photo first, then its neighbours, and follows a swipe', () => {
    const images = ['one', 'two', 'three', 'four'].map((name, index) => ({
      id: name,
      storageKey: `products/${name}.jpg`,
      altText: `Photo ${name}`,
      sortOrder: index,
      url: `https://example.com/products/${name}.jpg`,
    }));
    const product = createProduct({ images });
    const { container, unmount } = renderWithProviders(<ProductGallery product={product} />);
    const countMainImages = (root: HTMLElement) => (
      root.querySelectorAll('.relative.aspect-square.w-full img').length
    );
    expect(countMainImages(container)).toBe(1);
    unmount();

    vi.mocked(useEmblaCarousel).mockReturnValue([vi.fn(), emblaApi] as unknown as ReturnType<typeof useEmblaCarousel>);
    const running = renderWithProviders(<ProductGallery product={product} />);
    expect(countMainImages(running.container)).toBe(3);

    emblaApi.selectedScrollSnap.mockReturnValue(1);
    act(() => {
      emblaApi.on.mock.calls
        .filter(([eventName]) => eventName === 'select')
        .forEach(([, handler]) => (handler as () => void)());
    });
    expect(screen.getByText('2 / 4')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View image 2 of 4' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('enlarges the photo, zooms, moves between photos and gives focus back', async () => {
    vi.mocked(useEmblaCarousel).mockReturnValue([vi.fn(), undefined] as unknown as ReturnType<typeof useEmblaCarousel>);
    const user = userEvent.setup();
    renderWithProviders(
      <ProductGallery
        product={createProduct({
          name: 'Hello Kitty Plush',
          images: ['front', 'back'].map((name, index) => ({
            id: name,
            storageKey: `products/${name}.jpg`,
            altText: `Photo ${name}`,
            sortOrder: index,
            url: `https://example.com/products/${name}.jpg`,
          })),
        })}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Enlarge photo 1 of 2' }));
    const viewer = screen.getByRole('dialog', { name: 'Hello Kitty Plush photos' });
    const photo = within(viewer).getByAltText('Photo front');

    // A tall photo gets a tall frame, so nothing is cropped or padded.
    Object.defineProperties(photo, { naturalHeight: { value: 1200 }, naturalWidth: { value: 600 } });
    fireEvent.load(photo);
    expect(within(viewer).getByRole('button', { name: 'Zoom in' }).style.aspectRatio).toContain('0.5');

    await user.click(within(viewer).getByRole('button', { name: 'Zoom in' }));
    await user.keyboard('{ArrowRight}');
    expect(within(viewer).getByRole('button', { name: 'Zoom out' })).toBeInTheDocument();
    expect(within(viewer).getByText('1 / 2')).toBeInTheDocument();

    await user.click(within(viewer).getByRole('button', { name: 'Zoom out' }));
    await user.keyboard('{ArrowRight}');
    expect(within(viewer).getByAltText('Photo back')).toBeInTheDocument();
    expect(within(viewer).getByText('2 / 2')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Enlarge photo 2 of 2' })).toHaveFocus();
  });
});
