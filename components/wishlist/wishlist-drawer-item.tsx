'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { Button } from '@/components/ui/button';
import { StorefrontImage } from '@/components/ui/storefront-image';
import QueryConfigs from '@/configs/api/query-config';
import { useCartStore } from '@/hooks/use-cart';
import useCustomizeQuery from '@/hooks/use-customize-query';
import { type IProduct } from '@/interfaces/product';
import { type IWishlistItem } from '@/interfaces/wishlist';
import { formatPrice } from '@/lib/utils';
import { getProductPricePresentation } from '@/utils/product-pricing';
import { isProductSoldOut } from '@/utils/product-stock';

const ADDED_FEEDBACK_MS = 1200;
const PRODUCT_STALE_MS = 60 * 1000;
const PRICE_UNITS: Record<IWishlistItem['productType'], string | null> = { kuji: ' / ticket', standard: null };
const ACTION_CLASS_NAME = 'h-9 rounded-full px-3 text-xs font-semibold';

interface IWishlistDrawerItemProps {
  item: IWishlistItem;
  onClose: () => void;
  onRemove: (productId: string) => void;
}

/** The saved item only holds a name, photo and price, so stock and the current price come from the live product. */
export function WishlistDrawerItem({ item, onClose, onRemove }: IWishlistDrawerItemProps) {
  const addItem = useCartStore((state) => state.addItem);
  const [isAdded, setIsAdded] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const addedTimeoutRef = useRef<number | null>(null);
  const query = useCustomizeQuery<IProduct>({
    queryKey: ['products', 'detail', item.slug],
    queryFn: () => QueryConfigs.fetchProduct(item.slug),
    retry: false,
    staleTime: PRODUCT_STALE_MS,
  });
  const product = query.data?.data.data;
  const isGone = isAxiosError(query.error) && query.error.response?.status === 404;
  const isSoldOut = Boolean(product && isProductSoldOut(product));
  const variants = product?.variants ?? [];
  const needsVariantChoice = product?.productType === 'standard' && variants.length > 1;
  const priceLabel = (product && getProductPricePresentation(product).priceLabel)
    ?? formatPrice(item.priceCents, item.currency);
  const statusLabel = isGone ? 'No longer available' : isSoldOut ? 'Sold out' : null;
  const href = `/products/${item.slug}`;

  useEffect(() => () => {
    if (addedTimeoutRef.current !== null) {
      window.clearTimeout(addedTimeoutRef.current);
    }
  }, []);

  const handleAdd = () => {
    if (!product || isAdded) {
      return;
    }

    const variant = product.productType === 'standard' ? variants[0] : null;
    const result = addItem(
      product,
      1,
      variant ? { id: variant.id, name: variant.name, priceCents: variant.priceCents } : null,
    );

    if (!result.success) {
      setErrorMessage(result.message);
      return;
    }

    setErrorMessage(null);
    setIsAdded(true);
    addedTimeoutRef.current = window.setTimeout(() => setIsAdded(false), ADDED_FEEDBACK_MS);
  };

  return (
    <article className="rounded-[1.75rem] border border-border/70 bg-card p-4 pb-2" data-testid="wishlist-item">
      <div className="flex gap-4">
        <Link
          href={href}
          className="block h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-border/60 bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          onClick={onClose}
          // The name below links to the same page; one stop per product is enough.
          tabIndex={-1}
          aria-hidden="true"
        >
          <StorefrontImage src={item.imageUrl} alt="" label={item.name} sizes="80px" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            href={href}
            className="line-clamp-2 text-sm font-semibold leading-5 text-foreground transition-colors hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            onClick={onClose}
          >
            {item.name}
          </Link>
          <p className="mt-1 text-sm text-muted-foreground">
            {priceLabel}
            {PRICE_UNITS[item.productType]}
            {statusLabel ? <span className="font-medium text-foreground"> · {statusLabel}</span> : null}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {product && !isSoldOut ? (
              needsVariantChoice ? (
                <Button asChild variant="outline" className={ACTION_CLASS_NAME}>
                  <Link href={href} onClick={onClose} aria-label={`Choose options for ${item.name}`}>
                    Options
                  </Link>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className={ACTION_CLASS_NAME}
                  aria-label={isAdded ? `Added ${item.name} to cart` : `Add ${item.name} to cart`}
                  onClick={handleAdd}
                >
                  <span aria-live="polite">{isAdded ? 'Added' : 'Add to Cart'}</span>
                </Button>
              )
            ) : null}
            <Button
              type="button"
              variant="ghost"
              className="ml-auto h-9 rounded-full px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
              aria-label={`Remove ${item.name} from wishlist`}
              onClick={() => onRemove(item.id)}
            >
              Remove
            </Button>
          </div>
          {errorMessage ? (
            <p role="status" className="mt-1 pb-2 text-xs font-medium text-muted-foreground">{errorMessage}</p>
          ) : null}
        </div>
      </div>
    </article>
  );
}
