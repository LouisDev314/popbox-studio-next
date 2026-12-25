import type { IProductCard, IProductImage } from '@/interfaces/product';

type ProductWithImages = Pick<IProductCard, 'images' | 'productType'>;

// Older keys end in "-webp" instead of a real ".webp" extension.
const KUJI_PRODUCT_ASSET_PATTERN = /product[.-](?:webp|jpe?g|png|avif)$/;

export function getSortedProductImages(product: ProductWithImages): IProductImage[] {
  return product.images
    .map((image, index) => ({ image, index }))
    .sort((left, right) => {
      if (left.image.sortOrder !== right.image.sortOrder) {
        return left.image.sortOrder - right.image.sortOrder;
      }

      return left.index - right.index;
    })
    .map((entry) => entry.image);
}

export function getProductCoverImageIndex(product: ProductWithImages): number {
  const sortedImages = getSortedProductImages(product);

  if (product.productType === 'kuji' && sortedImages.length > 1) {
    // The first image is normally the wide campaign banner; skip it unless it already is the artwork.
    return KUJI_PRODUCT_ASSET_PATTERN.test(sortedImages[0].storageKey) ? 0 : 1;
  }

  return 0;
}

export function getProductCoverImage(product: ProductWithImages): IProductImage | undefined {
  return getSortedProductImages(product)[getProductCoverImageIndex(product)];
}

/** `photoNumber` tells a product's photos apart when they have no description of their own. */
export function getProductImageAltText(
  productName: string,
  altText: string | null | undefined,
  photoNumber = 1,
): string {
  const name = productName.trim();

  return altText?.trim() || (photoNumber > 1 ? `${name}, photo ${photoNumber}` : name);
}
