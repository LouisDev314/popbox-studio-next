import { type IProductCard } from '@/interfaces/product';
import { type IWishlistItem } from '@/interfaces/wishlist';
import { getProductCoverImage } from '@/utils/product-images';

export const WISHLIST_STORAGE_KEY = 'popbox-wishlist-storage';

export function mapProductToWishlistItem(product: IProductCard): IWishlistItem {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    imageUrl: getProductCoverImage(product)?.url ?? null,
    priceCents: product.priceCents,
    currency: product.currency,
    productType: product.productType,
  };
}
