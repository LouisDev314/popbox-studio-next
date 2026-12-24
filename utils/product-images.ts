import type { IProductCard, IProductImage } from '@/interfaces/product';

type ProductWithImages = Pick<IProductCard, 'images' | 'productType'>;

// Kuji cards may only receive the cover image; the product artwork shares its name with
// "product" in place of "cover" (e.g. "<name>-cover.webp" -> "<name>-product.webp").
// Older keys end in "-webp" instead of a real ".webp" extension, so both forms are supported.
const KUJI_COVER_ASSET_PATTERN = /cover([.-](?:webp|jpe?g|png|avif))(?=($|[?#]))/;
const KUJI_PRODUCT_ASSET_PATTERN = /product[.-](?:webp|jpe?g|png|avif)$/;

function replaceKujiCoverAssetPath(value: string | null): string | null {
  return value?.replace(KUJI_COVER_ASSET_PATTERN, 'product$1') ?? null;
}

function getKujiProductImageFromCoverImage(image: IProductImage): IProductImage | undefined {
  const productImageUrl = replaceKujiCoverAssetPath(image.url);

  if (!productImageUrl || productImageUrl === image.url) {
    return undefined;
  }

  return {
    ...image,
    id: `${image.id}-product-cover`,
    storageKey: replaceKujiCoverAssetPath(image.storageKey) ?? image.storageKey,
    url: productImageUrl,
  };
}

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
  const sortedImages = getSortedProductImages(product);
  const coverImage = sortedImages[getProductCoverImageIndex(product)];

  if (product.productType === 'kuji' && sortedImages.length === 1 && coverImage) {
    return getKujiProductImageFromCoverImage(coverImage) ?? coverImage;
  }

  return coverImage;
}

export function getProductImageAltText(
  productName: string,
  altText: string | null | undefined,
): string {
  return altText?.trim() || `${productName.trim()} product image`;
}
