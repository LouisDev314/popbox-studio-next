'use client';

import { type ReactNode, useState } from 'react';
import { Check } from 'lucide-react';
import { ProductActions } from '@/components/product/product-actions';
import { useLiveProduct } from '@/hooks/use-live-product';
import type { IProduct, IStorefrontProductVariant } from '@/interfaces/product';
import { cn, formatPrice } from '@/lib/utils';

const BLIND_BOX_COLLECTION_SLUG = 'blind-boxes';

function getInitialVariant(product: IProduct): IStorefrontProductVariant | null {
  const variants = product.variants ?? [];

  if (variants.length === 1) {
    return variants[0] ?? null;
  }

  return variants.find((variant) => variant.id === product.defaultVariantId) ?? null;
}

interface IStandardProductPurchasePanelProps {
  assurance?: ReactNode;
  product: IProduct;
  soldOutAlert?: ReactNode;
}

export function StandardProductPurchasePanel(props: IStandardProductPurchasePanelProps) {
  const { assurance, soldOutAlert } = props;
  const product = useLiveProduct(props.product);
  const variants = [...(product.variants ?? [])].sort(
    (left, right) => left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
  );
  const [chosenVariantId, setChosenVariantId] = useState(() => getInitialVariant(product)?.id ?? null);
  // Live stock may sell out the chosen variant, but never swaps it for another one behind the shopper's back.
  const selectedVariant = variants.find((variant) => variant.id === chosenVariantId) ?? getInitialVariant(product);
  const showSelector = variants.length > 1;
  // The photos show every design, so say before Add to Cart that the shopper doesn't pick one.
  const isRandomDesign = !showSelector
    && Boolean(selectedVariant?.isAvailable)
    && product.collections.some((collection) => collection.slug === BLIND_BOX_COLLECTION_SLUG);

  return (
    <>
      <div className="mt-5 flex flex-wrap items-baseline gap-2" aria-live="polite">
        <span className="text-2xl font-semibold text-primary-strong">
          {formatPrice(
            selectedVariant?.priceCents ?? product.minPriceCents,
            product.currency,
          )}
        </span>
        <span className="text-sm text-muted-foreground">{product.currency ?? 'CAD'}</span>
      </div>

      {showSelector ? (
        <fieldset className="mt-6">
          <legend className="text-sm font-semibold text-foreground">Variants</legend>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {variants.map((variant) => {
              const isSelected = variant.id === selectedVariant?.id;

              return (
                <label
                  key={variant.id}
                  className={cn(
                    // The radio itself is visually hidden, so the card carries its keyboard focus ring.
                    'flex min-h-12 items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm transition-colors duration-150 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background',
                    variant.isAvailable
                      ? isSelected
                        ? 'cursor-pointer ring-1 ring-primary ring-offset-0 bg-card hover:bg-primary/10 font-semibold text-primary-strong'
                        : 'cursor-pointer bg-card font-normal hover:bg-primary/10'
                      : 'cursor-not-allowed border-border/40 bg-muted/40 font-normal text-muted-foreground',
                  )}
                >
                  <input
                    type="radio"
                    name="product-variant"
                    value={variant.id}
                    checked={isSelected}
                    disabled={!variant.isAvailable}
                    onChange={() => setChosenVariantId(variant.id)}
                    className="sr-only"
                  />
                  <span className="min-w-0 break-words leading-snug">
                    {variant.name}
                    {!variant.isAvailable ? (
                      <span className="ml-2 text-xs font-normal">Sold out</span>
                    ) : null}
                  </span>
                  {isSelected ? <Check aria-hidden="true" className="size-4 shrink-0 text-primary-strong" /> : null}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      <div
        className={cn(
          'mt-5 w-fit rounded-2xl px-4 py-2 text-base font-semibold',
          selectedVariant?.isAvailable
            ? 'border border-primary/30 bg-primary/8 text-primary-strong'
            : 'border border-border bg-muted/60 text-muted-foreground',
        )}
        role="status"
        aria-live="polite"
      >
        {selectedVariant
          ? selectedVariant.isAvailable ? 'Stock Available' : 'Sold Out'
          : 'This product is currently unavailable.'}
      </div>

      {isRandomDesign ? (
        <p className="mt-5 text-sm font-medium text-foreground">You’ll receive 1 random design</p>
      ) : null}

      <ProductActions
        assurance={assurance}
        product={product}
        selectedVariant={selectedVariant}
        soldOutAlert={soldOutAlert}
      />
    </>
  );
}
