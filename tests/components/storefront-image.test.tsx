/* eslint-disable @next/next/no-img-element */

import { forwardRef, type ImgHTMLAttributes } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StorefrontImage } from '@/components/ui/storefront-image';

vi.mock('next/image', () => ({
  default: forwardRef<HTMLImageElement, ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean;
    priority?: boolean;
    unoptimized?: boolean;
  }>(function MockNextImage({
    alt,
    fill: _fill,
    priority: _priority,
    unoptimized,
    ...props
  }, ref) {
    return <img ref={ref} {...props} alt={alt ?? ''} data-unoptimized={unoptimized ? 'true' : undefined} />;
  }),
}));

describe('StorefrontImage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the skeleton as an overlay inside the image container until the image loads', () => {
    const { container } = render(
      <StorefrontImage
        src="https://example.com/products/figure.jpg"
        alt="Figure"
        className="rounded-2xl"
        sizes="20rem"
      />,
    );

    const skeleton = screen.getByTestId('storefront-image-skeleton');
    const image = screen.getByAltText('Figure');
    const wrapper = container.firstElementChild;

    expect(wrapper).toHaveClass('relative', 'h-full', 'w-full', 'rounded-2xl');
    expect(skeleton).toHaveClass('absolute', 'inset-0', 'h-full', 'w-full');
    expect(image).toHaveClass('opacity-0');

    fireEvent.load(image);

    expect(screen.queryByTestId('storefront-image-skeleton')).not.toBeInTheDocument();
    expect(image).toHaveClass('opacity-100');
  });

  it('renders immediately without a skeleton or opacity gate when requested', () => {
    render(
      <StorefrontImage
        src="https://example.com/products/hero.jpg"
        alt="Hero"
        sizes="100vw"
        revealImmediately
      />,
    );

    expect(screen.queryByTestId('storefront-image-skeleton')).not.toBeInTheDocument();
    expect(screen.getByAltText('Hero')).toHaveClass('opacity-100');
    expect(screen.getByAltText('Hero')).not.toHaveClass('transition-opacity', 'opacity-0');
  });

  it('shows a priority image without waiting for JavaScript, over its skeleton', () => {
    render(<StorefrontImage src="https://example.com/products/first.jpg" alt="First" sizes="20rem" priority />);

    expect(screen.getByAltText('First')).toHaveClass('opacity-100');
    expect(screen.getByAltText('First')).not.toHaveClass('opacity-0');
    expect(screen.getByTestId('storefront-image-skeleton')).toBeInTheDocument();
  });

  it('downloads only priority images ahead of scripts', () => {
    render(
      <>
        <StorefrontImage src="https://example.com/products/first.jpg" alt="First" sizes="20rem" priority />
        <StorefrontImage src="https://example.com/products/later.jpg" alt="Later" sizes="20rem" />
      </>,
    );

    expect(screen.getByAltText('First')).toHaveAttribute('fetchpriority', 'high');
    expect(screen.getByAltText('Later')).not.toHaveAttribute('fetchpriority');
  });

  it('shows the skeleton again when the image source changes', () => {
    const { rerender } = render(
      <StorefrontImage
        src="https://example.com/products/figure-1.jpg"
        alt="Figure"
        sizes="20rem"
      />,
    );

    fireEvent.load(screen.getByAltText('Figure'));

    expect(screen.queryByTestId('storefront-image-skeleton')).not.toBeInTheDocument();

    rerender(
      <StorefrontImage
        src="https://example.com/products/figure-2.jpg"
        alt="Figure"
        sizes="20rem"
      />,
    );

    expect(screen.getByTestId('storefront-image-skeleton')).toBeInTheDocument();
    expect(screen.getByAltText('Figure')).toHaveAttribute('src', 'https://example.com/products/figure-2.jpg');
  });

  it('does not leave cached complete images stuck behind the skeleton', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(640);

    render(
      <StorefrontImage
        src="https://example.com/products/cached-figure.jpg"
        alt="Cached figure"
        sizes="20rem"
      />,
    );

    await waitFor(() => {
      expect(screen.queryByTestId('storefront-image-skeleton')).not.toBeInTheDocument();
    });

    expect(screen.getByAltText('Cached figure')).toHaveClass('opacity-100');
  });

  it('retries the original file once before showing the text fallback', () => {
    render(
      <StorefrontImage
        src="https://example.com/products/plush.webp"
        alt="Hello Kitty plush"
        label="Sanrio Hello Kitty"
        sizes="20rem"
      />,
    );

    fireEvent.error(screen.getByAltText('Hello Kitty plush'));

    expect(screen.getByAltText('Hello Kitty plush')).toHaveAttribute('data-unoptimized', 'true');
    expect(screen.getByTestId('storefront-image-skeleton')).toBeInTheDocument();
    expect(screen.queryByText('SH')).not.toBeInTheDocument();

    fireEvent.error(screen.getByAltText('Hello Kitty plush'));

    expect(screen.getByText('SH')).toBeInTheDocument();
  });

  it('can bypass optimization for internal thumbnail surfaces', () => {
    render(
      <StorefrontImage
        src="https://example.com/products/admin-thumbnail.jpg"
        alt="Admin thumbnail"
        sizes="56px"
        unoptimized
      />,
    );

    expect(screen.getByAltText('Admin thumbnail')).toHaveAttribute('data-unoptimized', 'true');
  });
});
