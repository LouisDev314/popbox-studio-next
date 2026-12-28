'use client';

import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { StorefrontImage } from '@/components/ui/storefront-image';
import { type ICartItem } from '@/interfaces/cart';
import { formatPrice } from '@/lib/utils';
import { getCartItemUnitPrice, getCartItemUnitPriceLabel } from '@/utils/cart';
import { getProductCoverImage } from '@/utils/product-images';
import { getVariantDisplayName } from '@/utils/product-variant';

interface ICartPageItemProps {
  disabled?: boolean;
  /** Just brought back with Undo: its Remove button takes focus again. */
  isRestored?: boolean;
  limitMessage?: string | null;
  maxQuantity?: number | null;
  item: ICartItem;
  onDecrease: () => void;
  onIncrease: () => void;
  onRemove: () => void;
}

export function CartPageItem(props: ICartPageItemProps) {
  const unitPriceCents = getCartItemUnitPrice(props.item);
  const lineTotalCents = unitPriceCents * props.item.quantity;
  const unitPriceLabel = getCartItemUnitPriceLabel(props.item);
  const variantName = getVariantDisplayName(props.item.variant?.name);

  return (
    <article
      className="rounded-2xl border border-border/60 bg-card p-4 shadow-sm transition-opacity data-[disabled=true]:opacity-70 sm:p-5"
      data-disabled={props.disabled ? 'true' : undefined}
      data-testid="cart-item"
      data-product-slug={props.item.product.slug}
    >
      {/* At large text sizes the details drop below the image instead of running off the screen. */}
      <div className="flex flex-row flex-wrap gap-4">
        <Link
          href={`/products/${props.item.product.slug}`}
          className="size-24 shrink-0 overflow-hidden rounded-2xl border border-border/60 bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:size-28"
        >
          <StorefrontImage
            src={getProductCoverImage(props.item.product)?.url}
            alt={props.item.product.name}
            label={props.item.product.name}
            sizes="(max-width: 640px) 96px, 112px"
            imageClassName="transition-transform duration-300 hover:scale-[1.03]"
          />
        </Link>

        <div className="min-w-0 flex-[1_1_8rem]">
          <div className="flex flex-col gap-3">
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-3">
                <Link
                  href={`/products/${props.item.product.slug}`}
                  className="line-clamp-2 min-w-0 break-words text-base font-semibold text-foreground transition-colors hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  {props.item.product.name}
                </Link>
                <Button
                  autoFocus={props.isRestored}
                  type="button"
                  variant="ghost"
                  className="h-10 w-fit rounded-xl px-4 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={props.disabled}
                  onClick={props.onRemove}
                  aria-label={`Remove ${props.item.product.name} from cart`}
                  data-testid="cart-item-remove"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>

              {variantName ? (
                <p className="mt-2 text-sm font-medium text-muted-foreground">
                  Variant: {variantName}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 sm:mx-1.5">
            <QuantityStepper
              decreaseLabel={`Decrease quantity of ${props.item.product.name}`}
              increaseLabel={`Increase quantity of ${props.item.product.name}`}
              disabled={props.disabled}
              value={props.item.quantity}
              decreaseDisabled={props.item.quantity <= 1}
              increaseDisabled={props.maxQuantity !== null && props.maxQuantity !== undefined && props.item.quantity >= props.maxQuantity}
              onDecrease={props.onDecrease}
              onIncrease={props.onIncrease}
            />
            <div className="ml-auto text-right tabular-nums">
              <p className="text-lg font-semibold text-foreground">
                {formatPrice(lineTotalCents, props.item.product.currency)}
              </p>
              {unitPriceLabel ? <p className="text-xs text-muted-foreground sm:text-sm">{unitPriceLabel}</p> : null}
            </div>
          </div>

          {props.limitMessage ? (
            <p className="mt-3 text-sm font-medium text-muted-foreground">{props.limitMessage}</p>
          ) : null}
        </div>
      </div>
    </article>
  );
}
