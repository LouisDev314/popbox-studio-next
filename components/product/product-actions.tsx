'use client';

import Link from 'next/link';
import { type ComponentProps, type MouseEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Heart, Share, ShoppingBag } from 'lucide-react';
import { StickyAddToCartBar } from '@/components/product/sticky-add-to-cart-bar';
import { Button } from '@/components/ui/button';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { useCartStore } from '@/hooks/use-cart';
import { useStorefrontAlert } from '@/hooks/use-storefront-alert';
import { useWishlistStore } from '@/hooks/use-wishlist';
import {
  type IProduct,
  type IStorefrontProductVariant,
} from '@/interfaces/product';
import { shareProduct } from '@/lib/share-product';
import { flyProductImageToTarget } from '@/lib/ui/fly-to-target';
import { cn, formatPrice } from '@/lib/utils';
import { getProductCoverImage, getProductImageAltText } from '@/utils/product-images';
import { mapProductToWishlistItem } from '@/utils/wishlist';
import {
  getOrderLineFullMessage,
  getOrderLineLimitMessage,
  getProductCartQuantityLimit,
  getProductSellableQuantity,
  getProductInventoryStatusLabel,
  getProductSoldOutMessage,
  getRemainingQuantityMessage,
  isKujiProduct,
  isOrderLineLimitBinding,
  isProductSoldOut,
  MAX_IN_CART_MESSAGE,
} from '@/utils/product-stock';

interface IProductActionsProps {
  /** Shipping and authenticity facts under Add to Cart. The page passes them in, so they stay server-rendered. */
  assurance?: ReactNode;
  product: IProduct;
  selectedVariant?: IStorefrontProductVariant | null;
  /** Takes the place of Add to Cart when the product is sold out. */
  soldOutAlert?: ReactNode;
}

type TStorefrontAction = 'cart' | 'share' | 'wishlist';

interface IProductQuantityState {
  availabilityLabel: string;
  isAddDisabled: boolean;
  isOrderLimitBinding: boolean;
  isSoldOut: boolean;
  maxAddableQuantity: number;
  quantityCap: number;
}

interface IProductActionState {
  addButtonLabel: string;
  availabilityLabel: string;
  hasReachedCartLimit: boolean;
  increaseLimitMessage: string | null;
  isAddDisabled: boolean;
  quantityCap: number;
}

function getProductQuantityState(
  product: IProduct,
  currentCartQuantity: number,
  selectedVariant?: IStorefrontProductVariant | null,
): IProductQuantityState {
  if (!isKujiProduct(product)) {
    const sellableQuantity = selectedVariant?.isAvailable ? 20 : 0;
    const maxAddableQuantity = Math.max(0, sellableQuantity - currentCartQuantity);

    return {
      availabilityLabel: selectedVariant
        ? selectedVariant.isAvailable ? 'Stock Available' : 'Sold Out'
        : 'Select a variant',
      isAddDisabled: !selectedVariant?.isAvailable || maxAddableQuantity <= 0,
      isOrderLimitBinding: false,
      isSoldOut: Boolean(selectedVariant && !selectedVariant.isAvailable),
      maxAddableQuantity,
      quantityCap: Math.max(1, maxAddableQuantity),
    };
  }

  const sellableQuantity = getProductSellableQuantity(product);
  const maxAddableQuantity = Math.max(0, getProductCartQuantityLimit(product) - currentCartQuantity);
  const isSoldOut = sellableQuantity <= 0;
  const availabilityLabel = getProductInventoryStatusLabel(product);

  return {
    availabilityLabel: availabilityLabel
      ?? (isSoldOut ? 'Sold Out' : getRemainingQuantityMessage(product, sellableQuantity)),
    isAddDisabled: isSoldOut || maxAddableQuantity <= 0,
    isOrderLimitBinding: isOrderLineLimitBinding(product),
    isSoldOut,
    maxAddableQuantity,
    quantityCap: Math.max(1, maxAddableQuantity),
  };
}

function getAddButtonLabel(isSoldOut: boolean, hasReachedCartLimit: boolean): string {
  if (isSoldOut) {
    return 'Sold Out';
  }

  if (hasReachedCartLimit) {
    return 'Max in Cart';
  }

  return 'Add to Cart';
}

function getIncreaseLimitMessage(
  isKuji: boolean,
  isSoldOut: boolean,
  hasReachedCartLimit: boolean,
  maxAddableQuantity: number,
  isOrderLimitBinding: boolean,
): string | null {
  const product = { productType: isKuji ? 'kuji' : 'standard' } as const;

  if (isSoldOut) {
    return getProductSoldOutMessage(product);
  }

  if (hasReachedCartLimit) {
    // The quantity label already states the per-order cap, so say the cart is full rather than repeat it.
    return isOrderLimitBinding ? getOrderLineFullMessage(product) : MAX_IN_CART_MESSAGE;
  }

  if (isOrderLimitBinding) {
    return getOrderLineLimitMessage(product);
  }

  return getRemainingQuantityMessage(product, maxAddableQuantity);
}

function getProductActionState(
  product: IProduct,
  currentCartQuantity: number,
  selectedVariant?: IStorefrontProductVariant | null,
): IProductActionState {
  const isKuji = isKujiProduct(product);

  if (!isKuji && !selectedVariant) {
    return {
      addButtonLabel: 'Select a Variant',
      availabilityLabel: 'Select a variant',
      hasReachedCartLimit: false,
      increaseLimitMessage: 'Select a product variant before choosing a quantity.',
      isAddDisabled: true,
      quantityCap: 1,
    };
  }

  const quantityState = getProductQuantityState(product, currentCartQuantity, selectedVariant);
  const hasReachedCartLimit = quantityState.maxAddableQuantity <= 0 && !quantityState.isSoldOut;

  return {
    addButtonLabel: getAddButtonLabel(quantityState.isSoldOut, hasReachedCartLimit),
    availabilityLabel: quantityState.availabilityLabel,
    hasReachedCartLimit,
    increaseLimitMessage: getIncreaseLimitMessage(
      isKuji,
      quantityState.isSoldOut,
      hasReachedCartLimit,
      quantityState.maxAddableQuantity,
      quantityState.isOrderLimitBinding,
    ),
    isAddDisabled: quantityState.isAddDisabled,
    quantityCap: quantityState.quantityCap,
  };
}

function getStickyAddLabel(
  product: IProduct,
  selectedVariant: IStorefrontProductVariant | null,
  quantity: number,
): string {
  const total = formatPrice((selectedVariant?.priceCents ?? product.priceCents) * quantity, product.currency);
  return `Add to Cart · ${total}`;
}

const ACTION_COOLDOWN_MS = 300;
const ACTION_SUCCESS_FEEDBACK_FALLBACK_MS = 1200;
// A disabled button drops keyboard focus to the top of the page, so buttons that only pause stay focusable.
const PAUSED_BUTTON_CLASS_NAME = 'aria-disabled:pointer-events-none aria-disabled:opacity-50';
const SECONDARY_ACTION_BUTTON_CLASS_NAME = 'h-12 w-full rounded-2xl border-border/70 bg-background text-sm font-semibold text-foreground hover:bg-accent/70';

function WishlistActionButton(props: {
  feedback: 'added' | 'removed' | null;
  hasWishlistHydrated: boolean;
  isBusy: boolean;
  isWishlisted: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const isSuccessVisible = props.feedback !== null && props.isBusy;
  const isSaved = props.hasWishlistHydrated && props.isWishlisted;
  const normalLabel = isSaved ? 'Remove from Wishlist' : 'Add to Wishlist';
  const label = isSuccessVisible
    ? props.feedback === 'removed' ? 'Removed' : 'Added'
    : normalLabel;

  return (
    <Button
      type="button"
      variant="outline"
      aria-label={label}
      aria-pressed={isSaved}
      className={cn(
        SECONDARY_ACTION_BUTTON_CLASS_NAME,
        PAUSED_BUTTON_CLASS_NAME,
        'w-auto flex-1',
        isSaved ? 'border-primary/30 bg-accent hover:bg-accent' : undefined,
      )}
      aria-disabled={props.isBusy}
      onClick={props.onClick}
      data-testid="wishlist-toggle"
    >
      {isSuccessVisible ? (
        <span aria-live="polite">{label}</span>
      ) : (
        <>
          <Heart
            className={cn(
              'mr-2 h-5 w-5',
              isSaved ? 'text-primary-strong' : 'text-muted-foreground',
            )}
          />
          <span aria-live="polite">{label}</span>
        </>
      )}
    </Button>
  );
}

function SecondaryActions(props: {
  hasSoldOutAlert: boolean;
  isKuji: boolean;
  isShareBusy: boolean;
  isSoldOut: boolean;
  onShare: () => void;
  wishlist: ComponentProps<typeof WishlistActionButton>;
}) {
  const { wishlist } = props;
  const isSaved = wishlist.hasWishlistHydrated && wishlist.isWishlisted;

  return (
    <>
      <div className="flex flex-wrap gap-3">
        {props.isSoldOut ? (
          <Button
            asChild
            variant={props.hasSoldOutAlert ? 'outline' : 'default'}
            className="h-12 flex-1 rounded-2xl text-sm font-semibold"
          >
            <Link href={props.isKuji ? '/products?type=kuji' : '/products'}>
              {props.isKuji ? 'See other Ichiban Kuji' : 'See other products'}
            </Link>
          </Button>
        ) : <WishlistActionButton {...wishlist} />}

        <Button
          type="button"
          variant="outline"
          aria-label="Share product"
          className={cn(SECONDARY_ACTION_BUTTON_CLASS_NAME, PAUSED_BUTTON_CLASS_NAME, 'w-fit')}
          aria-disabled={props.isShareBusy}
          onClick={props.onShare}
        >
          <Share className="size-5" />
        </Button>
      </div>

      {/* Saving a sold-out product leads nowhere, so only someone who already saved it can take it off. */}
      {props.isSoldOut && (isSaved || wishlist.feedback) ? (
        <div className="flex"><WishlistActionButton {...wishlist} /></div>
      ) : null}
    </>
  );
}

function AddToCartButton(props: {
  addButtonLabel: string;
  disabled: boolean;
  isSuccessVisible: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const label = props.isSuccessVisible ? 'Added' : props.addButtonLabel;

  return (
    <Button
      size="lg"
      aria-label={label}
      className={cn(PAUSED_BUTTON_CLASS_NAME, 'mt-5 h-14 w-full rounded-xl text-lg font-semibold')}
      aria-disabled={props.disabled}
      onClick={props.onClick}
      data-testid="add-to-cart"
    >
      {props.isSuccessVisible ? (
        <span aria-live="polite">{label}</span>
      ) : (
        <>
          <ShoppingBag className="mr-2 h-5 w-5" />
          <span aria-live="polite">
            {props.addButtonLabel}
          </span>
        </>
      )}
    </Button>
  );
}

export function ProductActions(props: IProductActionsProps) {
  const addItem = useCartStore((state) => state.addItem);
  const cartItems = useCartStore((state) => state.items);
  const hasWishlistHydrated = useWishlistStore((state) => state.hasHydrated);
  const toggleWishlistItem = useWishlistStore((state) => state.toggleWishlistItem);
  const isWishlisted = useWishlistStore((state) => state.isProductWishlisted(props.product.id));
  const [quantity, setQuantity] = useState(1);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [cartFeedback, setCartFeedback] = useState<'added' | null>(null);
  const [wishlistFeedback, setWishlistFeedback] = useState<'added' | 'removed' | null>(null);
  const [busyAction, setBusyAction] = useState<TStorefrontAction | null>(null);
  const [disabledActions, setDisabledActions] = useState<Record<TStorefrontAction, boolean>>({
    cart: false,
    share: false,
    wishlist: false,
  });
  const cooldownUntilRef = useRef<Record<TStorefrontAction, number>>({
    cart: 0,
    share: 0,
    wishlist: 0,
  });
  const releaseTimeoutRef = useRef<Record<TStorefrontAction, number | null>>({
    cart: null,
    share: null,
    wishlist: null,
  });
  const addToCartRef = useRef<HTMLDivElement | null>(null);
  const { showSuccess } = useStorefrontAlert();
  const selectedVariant = props.selectedVariant ?? (
    props.product.productType === 'standard' && props.product.variants?.length === 1
      ? props.product.variants[0]
      : null
  );

  const flyImage = getProductCoverImage(props.product) ?? props.product.images[0] ?? null;
  const currentCartQuantity = cartItems.find((item) => (
    item.product.id === props.product.id
    && (
      props.product.productType === 'kuji'
      || item.variant?.id === selectedVariant?.id
    )
  ))?.quantity ?? 0;
  const actionState = getProductActionState(
    props.product,
    currentCartQuantity,
    selectedVariant,
  );
  const quantityCap = actionState.quantityCap;
  const clampedQuantity = Math.min(quantity, quantityCap);
  const isCartBusy = disabledActions.cart;
  const isShareBusy = disabledActions.share;
  const isWishlistBusy = disabledActions.wishlist;
  const isKuji = isKujiProduct(props.product);
  const isSoldOut = isProductSoldOut(props.product);
  const isCartSuccessVisible = cartFeedback !== null && isCartBusy;
  const fireProductFlyAnimation = (target: 'cart' | 'wishlist', sourceElement: Element) => {
    try {
      flyProductImageToTarget({
        imageAlt: getProductImageAltText(props.product.name, flyImage?.altText),
        imageUrl: flyImage?.url,
        sourceElement,
        target,
      });
    } catch {
      // Decorative feedback must never affect product actions.
    }
  };

  useEffect(() => {
    const releaseTimeouts = releaseTimeoutRef.current;

    return () => {
      if (releaseTimeouts.cart !== null) {
        window.clearTimeout(releaseTimeouts.cart);
      }

      if (releaseTimeouts.share !== null) {
        window.clearTimeout(releaseTimeouts.share);
      }

      if (releaseTimeouts.wishlist !== null) {
        window.clearTimeout(releaseTimeouts.wishlist);
      }
    };
  }, []);

  const completeGuardedAction = useCallback((action: TStorefrontAction) => {
    const existingTimeoutId = releaseTimeoutRef.current[action];

    if (existingTimeoutId !== null) {
      window.clearTimeout(existingTimeoutId);
      releaseTimeoutRef.current[action] = null;
    }

    cooldownUntilRef.current[action] = 0;

    setDisabledActions((currentDisabledActions) => ({
      ...currentDisabledActions,
      [action]: false,
    }));

    setBusyAction((currentBusyAction) => (currentBusyAction === action ? null : currentBusyAction));
    if (action === 'cart') {
      setCartFeedback(null);
    }

    if (action === 'wishlist') {
      setWishlistFeedback(null);
    }
  }, []);

  const scheduleActionRelease = (action: TStorefrontAction, timeoutMs: number) => {
    const existingTimeoutId = releaseTimeoutRef.current[action];

    if (existingTimeoutId !== null) {
      window.clearTimeout(existingTimeoutId);
    }

    releaseTimeoutRef.current[action] = window.setTimeout(() => {
      completeGuardedAction(action);
    }, timeoutMs);
  };

  const activateGuardedAction = (action: TStorefrontAction) => {
    if (busyAction === action || disabledActions[action]) {
      return false;
    }

    const now = Date.now();

    if (cooldownUntilRef.current[action] > now) {
      return false;
    }

    cooldownUntilRef.current[action] = now + ACTION_COOLDOWN_MS;
    setBusyAction(action);
    setDisabledActions((currentDisabledActions) => ({
      ...currentDisabledActions,
      [action]: true,
    }));

    return true;
  };

  const runGuardedAction = (action: TStorefrontAction, fn: () => boolean) => {
    if (!activateGuardedAction(action)) {
      return;
    }

    let didShowFeedback = false;

    try {
      didShowFeedback = fn();
    } finally {
      scheduleActionRelease(action, didShowFeedback ? ACTION_SUCCESS_FEEDBACK_FALLBACK_MS : ACTION_COOLDOWN_MS);
    }
  };

  const runGuardedAsyncAction = async (action: TStorefrontAction, fn: () => Promise<void>) => {
    if (!activateGuardedAction(action)) {
      return;
    }

    try {
      await fn();
    } finally {
      scheduleActionRelease(action, ACTION_COOLDOWN_MS);
    }
  };

  const handleAdd = (event: MouseEvent<HTMLButtonElement>) => {
    if (actionState.isAddDisabled) {
      return;
    }

    const sourceElement = event.currentTarget;

    void runGuardedAction('cart', () => {
      const result = addItem(
        props.product,
        clampedQuantity,
        props.product.productType === 'standard' && selectedVariant
          ? {
            id: selectedVariant.id,
            name: selectedVariant.name,
            priceCents: selectedVariant.priceCents,
          }
          : null,
      );

      if (!result.success) {
        setCartFeedback(null);
        setFeedbackMessage(result.message);
        return false;
      }

      setFeedbackMessage(null);
      setCartFeedback('added');
      setQuantity(1);
      fireProductFlyAnimation('cart', sourceElement);
      return true;
    });
  };

  const handleShare = () => {
    void runGuardedAsyncAction('share', async () => {
      const result = await shareProduct({
        title: props.product.name,
        description: props.product.description,
        url: window.location.href,
      });

      if (result.status === 'copied') {
        showSuccess('Product link copied');
        return;
      }

      if (result.status === 'failed') {
        showSuccess('Product not shared', 'Please copy the URL from your browser.', 'warning');
      }
    });
  };

  const handleWishlistToggle = (event: MouseEvent<HTMLButtonElement>) => {
    const sourceElement = event.currentTarget;

    void runGuardedAction('wishlist', () => {
      const nextFeedback = isWishlisted ? 'removed' : 'added';

      toggleWishlistItem(mapProductToWishlistItem(props.product));
      setWishlistFeedback(nextFeedback);

      if (!isWishlisted) {
        fireProductFlyAnimation('wishlist', sourceElement);
      }

      return true;
    });
  };

  const stepperProps: ComponentProps<typeof QuantityStepper> = {
    disabled: actionState.isAddDisabled,
    value: clampedQuantity,
    decreaseDisabled: clampedQuantity <= 1,
    increaseDisabled: clampedQuantity >= quantityCap,
    onDecrease: () => {
      setFeedbackMessage(null);
      setQuantity(Math.max(1, clampedQuantity - 1));
    },
    onIncrease: () => {
      if (clampedQuantity >= quantityCap) {
        setFeedbackMessage(actionState.increaseLimitMessage);
        return;
      }

      setFeedbackMessage(null);
      setQuantity(Math.min(quantityCap, clampedQuantity + 1));
    },
  };

  return (
    <div className="mt-8 space-y-4" data-testid="product-actions">
      {/* Nothing to buy: the status above says so, and an alert or a way to other products takes this card's place. */}
      {isSoldOut ? props.soldOutAlert : (
        <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-sm">
          <div className="flex flex-row flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-medium text-lg">Quantity</p>
              {isKuji && isOrderLineLimitBinding(props.product) ? (
                <p className="mt-0.5 text-sm text-muted-foreground">{getOrderLineLimitMessage(props.product)}</p>
              ) : null}
            </div>
            <QuantityStepper {...stepperProps} />
          </div>

          {actionState.hasReachedCartLimit ? (
            <p className="mt-3 text-sm font-medium text-muted-foreground">
              {actionState.increaseLimitMessage}
            </p>
          ) : null}

          {!actionState.hasReachedCartLimit && feedbackMessage ? (
            <p className="mt-3 text-sm font-medium text-foreground">{feedbackMessage}</p>
          ) : null}

          <div ref={addToCartRef}>
            <AddToCartButton
              addButtonLabel={actionState.addButtonLabel}
              disabled={actionState.isAddDisabled || isCartBusy}
              isSuccessVisible={isCartSuccessVisible}
              onClick={handleAdd}
            />
          </div>

          {props.assurance}
        </div>
      )}

      <SecondaryActions
        hasSoldOutAlert={Boolean(props.soldOutAlert)}
        isKuji={isKuji}
        isShareBusy={isShareBusy}
        isSoldOut={isSoldOut}
        onShare={handleShare}
        wishlist={{
          feedback: wishlistFeedback,
          hasWishlistHydrated,
          isBusy: isWishlistBusy,
          isWishlisted,
          onClick: handleWishlistToggle,
        }}
      />

      <StickyAddToCartBar
        anchorRef={addToCartRef}
        isAvailable={!actionState.isAddDisabled}
        isBusy={isCartBusy}
        label={isCartSuccessVisible ? 'Added' : getStickyAddLabel(props.product, selectedVariant, clampedQuantity)}
        onClick={handleAdd}
        stepper={stepperProps}
      />
    </div>
  );
}
