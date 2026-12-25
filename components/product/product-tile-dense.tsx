'use client';

import Link from 'next/link';
import { type MouseEvent } from 'react';
import { Heart } from 'lucide-react';
import { SoldOutOverlay } from '@/components/ui/sold-out-overlay';
import { StorefrontImage } from '@/components/ui/storefront-image';
import { useWishlistStore } from '@/hooks/use-wishlist';
import type { IProductCard } from '@/interfaces/product';
import { cn } from '@/lib/utils';
import {
  getProductCoverImage,
  getProductImageAltText,
} from '@/utils/product-images';
import { getProductPricePresentation } from '@/utils/product-pricing';
import { mapProductToWishlistItem } from '@/utils/wishlist';
import { type IAnalyticsListContext, trackSelectItem } from '@/lib/analytics';

// Tiles are 46vw wide on phones. 3x screens ask for 31vw, which picks the 414px file instead of the 640px one
// and still gives every tile about two image pixels per CSS pixel.
const PHONE_TILE_SIZES = '(max-width: 639px) and (min-resolution: 2.5dppx) 31vw, (max-width: 639px) 46vw';
const DENSE_PRODUCT_IMAGE_SIZES = `${PHONE_TILE_SIZES}, (max-width: 767px) 30vw, (max-width: 1023px) 230px, (max-width: 1279px) 23vw, (max-width: 1535px) 294px, 358px`;
const FILTERED_PRODUCT_IMAGE_SIZES = `${PHONE_TILE_SIZES}, (max-width: 767px) 30vw, (max-width: 1023px) 230px, (max-width: 1279px) 17vw, (max-width: 1535px) 214px, 278px`;

interface IProductTileDenseProps {
  index?: number;
  list?: IAnalyticsListContext;
  product: IProductCard;
  priority?: boolean;
  // Shows the image as soon as it arrives, without preloading it.
  revealImmediately?: boolean;
  sizes?: string;
}

function ProductTileWishlistButton(props: { isSoldOut: boolean; product: IProductCard }) {
  const { product } = props;
  const hasWishlistHydrated = useWishlistStore((state) => state.hasHydrated);
  const isWishlisted = useWishlistStore((state) => state.isProductWishlisted(product.id));
  const toggleWishlistItem = useWishlistStore((state) => state.toggleWishlistItem);
  const isWishlistActive = hasWishlistHydrated && isWishlisted;
  const wishlistLabel = isWishlistActive
    ? `Remove ${product.name} from wishlist`
    : `Add ${product.name} to wishlist`;

  const handleWishlistClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    toggleWishlistItem(mapProductToWishlistItem(product));
  };

  // Saving a sold-out product leads nowhere, so its heart only shows to take it off the wishlist.
  if (props.isSoldOut && !isWishlistActive) {
    return null;
  }

  return (
    <button
      type="button"
      aria-label={wishlistLabel}
      aria-pressed={isWishlistActive}
      className={cn(
        'cursor-pointer absolute right-2 top-2 z-10 flex size-8 xl:size-9 after:absolute after:-inset-1.5 after:rounded-full after:content-[\'\'] items-center justify-center rounded-full border border-white/70 bg-white/85 text-muted-foreground shadow-sm backdrop-blur-sm transition-colors hover:border-primary/30  hover:text-primary-strong focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ',
        isWishlistActive && 'border-primary/30 text-primary-strong',
      )}
      onClick={handleWishlistClick}
      data-testid="product-card-wishlist-toggle"
    >
      <Heart
        aria-hidden="true"
        className={cn(
          'size-4.5 xl:size-5',
          isWishlistActive && 'fill-current',
        )}
      />
    </button>
  );
}

export function ProductTileDense(props: IProductTileDenseProps) {
  const { product, priority = false, sizes = DENSE_PRODUCT_IMAGE_SIZES } = props;
  const pricePresentation = getProductPricePresentation(product);
  const isSoldOut = pricePresentation.availabilityLabel === 'Sold out';
  const coverImage = getProductCoverImage(product);
  const isKuji = product.productType === 'kuji';
  // Most Kuji names already say so; label only the ones that don't, so a mixed grid never repeats itself.
  const showKujiLabel = isKuji && !/kuji/i.test(product.name);
  const priceLabel = pricePresentation.priceLabel;

  return (
    <div className="relative">
      <Link
        href={`/products/${product.slug}`}
        className="group block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        data-testid="product-card"
        data-product-slug={product.slug}
        data-product-type={product.productType}
        onClick={() => {
          if (props.list && props.index !== undefined) {
            trackSelectItem(product, props.list, props.index);
          }
        }}
      >
        <div className="relative aspect-square overflow-hidden rounded-xl">
          <StorefrontImage
            src={coverImage?.url}
            alt={getProductImageAltText(product.name, coverImage?.altText)}
            label={product.name}
            priority={priority}
            revealImmediately={props.revealImmediately}
            className={props.revealImmediately ? 'bg-muted' : undefined}
            sizes={sizes}
            imageClassName="object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]"
          />

          {isSoldOut ? <SoldOutOverlay /> : null}
        </div>

        <div className="mt-2 px-0.5 flex flex-col gap-1">
          {showKujiLabel ? (
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Ichiban Kuji
            </span>
          ) : null}
          <p className="line-clamp-2 text-sm leading-5 text-foreground">
            {product.name}
          </p>

          <span className="text-sm font-semibold text-primary-strong">
            {priceLabel ?? pricePresentation.availabilityLabel}
            {isKuji && priceLabel ? (
              <span className="font-normal text-muted-foreground"> / ticket</span>
            ) : null}
          </span>
        </div>
      </Link>

      <ProductTileWishlistButton isSoldOut={isSoldOut} product={product} />
    </div>
  );
}

export { DENSE_PRODUCT_IMAGE_SIZES, FILTERED_PRODUCT_IMAGE_SIZES };
