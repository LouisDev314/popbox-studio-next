import { describe, expect, it } from 'vitest';
import { mapProductToWishlistItem } from '@/utils/wishlist';
import { createProductCard } from '../fixtures';

describe('wishlist items', () => {
  it('saves the kuji product artwork instead of the campaign banner', () => {
    const images = ['cover', 'product'].map((name, sortOrder) => ({
      id: name,
      storageKey: `products/kuji-blue-lock-${name}.webp`,
      altText: null,
      sortOrder,
      url: `https://example.com/products/kuji-blue-lock-${name}.webp`,
    }));

    expect(mapProductToWishlistItem(createProductCard({ productType: 'kuji', images })).imageUrl).toBe(images[1].url);
    expect(mapProductToWishlistItem(createProductCard({ productType: 'standard', images })).imageUrl).toBe(images[0].url);
  });
});
