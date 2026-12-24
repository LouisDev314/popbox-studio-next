import { describe, expect, it } from 'vitest';
import { mapProductToWishlistItem } from '@/utils/wishlist';
import { createProductCard } from '../fixtures';

describe('wishlist items', () => {
  it('saves the kuji product artwork instead of the campaign banner', () => {
    const image = {
      id: 'banner',
      storageKey: 'products/kuji-blue-lock-cover.webp',
      altText: null,
      sortOrder: 1,
      url: 'https://example.com/products/kuji-blue-lock-cover.webp',
    };

    expect(mapProductToWishlistItem(createProductCard({ productType: 'kuji', images: [image] })).imageUrl)
      .toBe('https://example.com/products/kuji-blue-lock-product.webp');
    expect(mapProductToWishlistItem(createProductCard({ productType: 'standard', images: [image] })).imageUrl)
      .toBe(image.url);
  });
});
