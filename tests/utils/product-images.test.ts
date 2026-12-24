import { describe, expect, it } from 'vitest';
import {
  getProductCoverImage,
  getProductImageAltText,
  getSortedProductImages,
} from '@/utils/product-images';
import { createProductCard } from '../fixtures';

describe('product image helpers', () => {
  it('uses provided alt text or a descriptive product-name fallback', () => {
    expect(getProductImageAltText('Kuji Cardcaptor Sakura: 25th Anniversary', null))
      .toBe('Kuji Cardcaptor Sakura: 25th Anniversary product image');
    expect(getProductImageAltText('Ichiban Figure', ' Front view ')).toBe('Front view');
    expect(getProductImageAltText('Ichiban Figure', '   ')).toBe('Ichiban Figure product image');
  });

  it('sorts product images by sortOrder without mutating the source images', () => {
    const product = createProductCard({
      images: [
        {
          id: 'second',
          storageKey: 'products/second.jpg',
          altText: 'Second image',
          sortOrder: 1,
          url: 'https://example.com/products/second.jpg',
        },
        {
          id: 'first',
          storageKey: 'products/first.jpg',
          altText: 'First image',
          sortOrder: 0,
          url: 'https://example.com/products/first.jpg',
        },
      ],
    });

    const sortedImages = getSortedProductImages(product);

    expect(sortedImages.map((image) => image.id)).toEqual(['first', 'second']);
    expect(product.images.map((image) => image.id)).toEqual(['second', 'first']);
  });

  it('keeps the product artwork when a kuji has it before the campaign banner', () => {
    const image = (name: string) => ({
      id: name, storageKey: `products/${name}.webp`, altText: null, sortOrder: 1, url: `https://example.com/products/${name}.webp`,
    });

    expect(getProductCoverImage(createProductCard({
      productType: 'kuji',
      images: [image('kuji-haikyu-product'), image('kuji-haikyu-cover')],
    }))?.id).toBe('kuji-haikyu-product');
    expect(getProductCoverImage(createProductCard({
      productType: 'kuji',
      images: [image('kuji-blue-lock-cover'), image('kuji-blue-lock-product')],
    }))?.id).toBe('kuji-blue-lock-product');
  });

  it('uses the second sorted image for kuji covers and the first sorted image for standard covers', () => {
    const images = [
      {
        id: 'display-cover',
        storageKey: 'products/display-cover.jpg',
        altText: 'Display cover',
        sortOrder: 1,
        url: 'https://example.com/products/display-cover.jpg',
      },
      {
        id: 'banner',
        storageKey: 'products/banner.jpg',
        altText: 'Banner',
        sortOrder: 0,
        url: 'https://example.com/products/banner.jpg',
      },
    ];

    expect(getProductCoverImage(createProductCard({ productType: 'kuji', images }))?.id).toBe('display-cover');
    expect(getProductCoverImage(createProductCard({ productType: 'standard', images }))?.id).toBe('banner');
  });

  it('derives kuji product artwork when card payloads only include the cover-webp image', () => {
    const coverImage = {
      id: 'cover-image',
      storageKey: 'products/kuji-blue-lock-cover-webp',
      altText: 'Blue Lock cover',
      sortOrder: 0,
      url: 'https://example.com/products/kuji-blue-lock-cover-webp',
    };

    expect(getProductCoverImage(createProductCard({
      productType: 'kuji',
      images: [coverImage],
    }))).toMatchObject({
      altText: 'Blue Lock cover',
      storageKey: 'products/kuji-blue-lock-product-webp',
      url: 'https://example.com/products/kuji-blue-lock-product-webp',
    });

    expect(getProductCoverImage(createProductCard({
      productType: 'standard',
      images: [coverImage],
    }))?.url).toBe('https://example.com/products/kuji-blue-lock-cover-webp');
  });
  it('derives kuji product artwork when the cover key has a real file extension', () => {
    const coverImage = {
      id: 'cover-image',
      storageKey: 'products/ichiban-kuji-blue-lock-cover.webp',
      altText: null,
      sortOrder: 0,
      url: 'https://example.com/media/product-images/products/ichiban-kuji-blue-lock-cover.webp',
    };

    expect(getProductCoverImage(createProductCard({
      productType: 'kuji',
      images: [coverImage],
    }))).toMatchObject({
      storageKey: 'products/ichiban-kuji-blue-lock-product.webp',
      url: 'https://example.com/media/product-images/products/ichiban-kuji-blue-lock-product.webp',
    });
  });

  it('derives kuji product artwork from non-webp cover images', () => {
    const coverImage = {
      id: 'cover-image',
      storageKey: 'products/kuji-re-zero-cover-jpg',
      altText: null,
      sortOrder: 1,
      url: 'https://example.com/products/kuji-re-zero-cover-jpg',
    };

    expect(getProductCoverImage(createProductCard({
      productType: 'kuji',
      images: [coverImage],
    }))).toMatchObject({
      storageKey: 'products/kuji-re-zero-product-jpg',
      url: 'https://example.com/products/kuji-re-zero-product-jpg',
    });
  });
});
