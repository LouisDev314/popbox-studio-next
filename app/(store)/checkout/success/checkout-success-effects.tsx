'use client';

import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import QueryConfigs from '@/configs/api/query-config';
import { CheckoutSuccessSkeleton } from '@/components/store/storefront-page-skeletons';
import { useCartStore } from '@/hooks/use-cart';
import { useCheckoutUiStore } from '@/hooks/use-checkout-ui';
import useCustomizeQuery from '@/hooks/use-customize-query';
import { useWishlistStore } from '@/hooks/use-wishlist';
import type { IOrderDetail } from '@/interfaces/order';
import { cn } from '@/lib/utils';
import {
  clearSavedCheckoutAttempt,
  clearSavedCheckoutDetails,
  getPurchasedLinesFromOrder,
  getPurchasedProductIdsFromOrder,
  isFinalizedCheckoutOrder,
  isOrderCleanedUp,
  markOrderCleanedUp,
} from '@/utils/checkout';
import { isCheckoutNotPaidError } from '@/utils/api-errors';
import { useAnalyticsReady } from '@/components/analytics/ecommerce-trackers';
import { trackPurchaseOnce } from '@/lib/analytics';

interface ICheckoutSuccessEffectsProps {
  children?: ReactNode;
  sessionId: string;
  order: IOrderDetail;
}

export function CheckoutSuccessChromeReady(props: { sessionId: string }) {
  const markCheckoutSuccessCleanupComplete = useCheckoutUiStore((state) => (
    state.markCheckoutSuccessCleanupComplete
  ));
  const hasMarkedReady = useRef(false);

  useEffect(() => {
    if (hasMarkedReady.current) {
      return;
    }

    hasMarkedReady.current = true;
    markCheckoutSuccessCleanupComplete(props.sessionId);
  }, [markCheckoutSuccessCleanupComplete, props.sessionId]);

  return null;
}

// Backs off over about a minute: payment webhooks are usually instant but can lag.
const CHECKOUT_FINALIZATION_RETRY_DELAYS_MS = [1_500, 1_500, 2_000, 3_000, 5_000, 8_000, 10_000, 10_000, 10_000, 10_000];

export function CheckoutSuccessFinalizing(props: { isPaid: boolean; message: string; sessionId: string }) {
  const router = useRouter();
  // Only the backend can say that the payment went through. Until then, the page makes no promise about it.
  const [isPaid, setIsPaid] = useState(props.isPaid);
  const [isRetryExhausted, setIsRetryExhausted] = useState(false);

  useEffect(() => {
    let isCancelled = false;
    let timeoutId: number | undefined;
    let attempts = 0;

    const pollForFinalizedOrder = async () => {
      try {
        const response = await QueryConfigs.fetchCheckoutSuccess(props.sessionId);
        const successData = response.data.data;

        if (!isCancelled) {
          setIsPaid(true);
          // The refreshed page replaces this one. Keep polling in case it couldn't load the order.
          if (!successData.pending) router.refresh();
        }
      } catch (error) {
        // The refreshed page says that nothing was paid. Any other failure is worth the bounded retry below.
        if (!isCancelled && isCheckoutNotPaidError(error)) router.refresh();
      }

      attempts += 1;

      if (isCancelled) {
        return;
      }

      const delay = CHECKOUT_FINALIZATION_RETRY_DELAYS_MS[attempts - 1];

      if (delay === undefined) {
        setIsRetryExhausted(true);
        return;
      }

      timeoutId = window.setTimeout(pollForFinalizedOrder, delay);
    };

    void pollForFinalizedOrder();

    return () => {
      isCancelled = true;

      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [props.sessionId, router]);

  return (
    <div role="status" className="flex flex-col items-center">
      {isRetryExhausted ? null : (
        <Loader2 aria-hidden="true" className="mb-6 size-8 animate-spin text-muted-foreground motion-reduce:animate-none" />
      )}
      <h1 className="mb-4 text-3xl font-bold text-foreground">
        {isRetryExhausted
          ? isPaid ? 'Still preparing your order' : 'We couldn’t load your order'
          : isPaid ? 'Finalizing your order…' : 'Checking your order…'}
      </h1>
      <p className="max-w-xl text-muted-foreground">
        {isRetryExhausted
          ? isPaid
            ? 'We received your payment, so please don’t pay again. This is taking longer than usual. We’ll email your confirmation as soon as it’s ready.'
            : 'We couldn’t check your payment. Refresh this page, or contact us before paying again.'
          : props.message}
      </p>
      {isRetryExhausted ? (
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button type="button" size="lg" className="rounded-full" onClick={() => window.location.reload()}>
            Refresh
          </Button>
          <Button asChild variant="outline" size="lg" className="rounded-full">
            <Link href="/contact">Contact Support</Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Only a request from the browser can store the cookie that opens this order's pages. */
function useOrderAccess(sessionId: string) {
  return useCustomizeQuery({
    queryKey: ['checkout-success', sessionId],
    queryFn: async () => {
      const response = await QueryConfigs.fetchCheckoutSuccess(sessionId);
      // The cookie only comes with a finished order, so anything else counts as a failed try.
      if (response.data.data.pending) throw new Error('The order is still being prepared.');
      return response;
    },
    retry: 3,
    staleTime: Infinity,
  });
}

/** A link to one of the order's pages. It waits for access, so pressing it early can't fail. */
export function OrderAccessLink({ sessionId, ...linkProps }: ComponentProps<typeof Link> & { sessionId: string }) {
  const { isFetching, isSuccess, refetch } = useOrderAccess(sessionId);
  const { children, className } = linkProps;

  if (!isSuccess && !isFetching) {
    return (
      <button type="button" className={className} onClick={() => void refetch()}>
        Couldn’t open your order. Try again
      </button>
    );
  }

  if (!isSuccess) {
    return <a role="link" aria-disabled="true" className={cn(className, 'cursor-wait opacity-60')}>{children}</a>;
  }

  return <Link {...linkProps} />;
}

export function CheckoutSuccessEffects(props: ICheckoutSuccessEffectsProps) {
  useOrderAccess(props.sessionId);
  const isAnalyticsReady = useAnalyticsReady();
  const isFinalizedOrder = isFinalizedCheckoutOrder(props.order);

  const hasCartHydrated = useCartStore((state) => state.hasHydrated);
  const removePurchasedLines = useCartStore((state) => state.removePurchasedLines);
  const hasWishlistHydrated = useWishlistStore((state) => state.hasHydrated);
  const removeWishlistItems = useWishlistStore((state) => state.removeWishlistItems);
  const markCheckoutSuccessCleanupComplete = useCheckoutUiStore((state) => (
    state.markCheckoutSuccessCleanupComplete
  ));
  const isCleanupComplete = useCheckoutUiStore((state) => state.checkoutSuccessCleanupSessionId === props.sessionId);

  const hasCleanedUp = useRef(false);
  const hasTrackedPurchase = useRef(false);

  useEffect(() => {
    if (!isAnalyticsReady || hasTrackedPurchase.current) {
      return;
    }

    if (trackPurchaseOnce(props.order)) {
      hasTrackedPurchase.current = true;
    }
  }, [isAnalyticsReady, props.order]);

  useEffect(() => {
    if (
      hasCleanedUp.current ||
      !hasCartHydrated ||
      !hasWishlistHydrated
    ) {
      return;
    }

    // A refunded order leaves the cart alone, but the header still has to come back.
    if (!isFinalizedOrder) {
      markCheckoutSuccessCleanupComplete(props.sessionId);
      return;
    }

    useCheckoutUiStore.getState().endCheckout();

    // Once per order: opened again later, the cart and the saved checkout may belong to a new purchase.
    if (!isOrderCleanedUp(props.order.publicId)) {
      clearSavedCheckoutAttempt();
      clearSavedCheckoutDetails();
      removePurchasedLines(getPurchasedLinesFromOrder(props.order));
      removeWishlistItems(getPurchasedProductIdsFromOrder(props.order));
      markOrderCleanedUp(props.order.publicId);
    }

    hasCleanedUp.current = true;
    markCheckoutSuccessCleanupComplete(props.sessionId);
  }, [
    hasCartHydrated,
    hasWishlistHydrated,
    isFinalizedOrder,
    markCheckoutSuccessCleanupComplete,
    props.order,
    props.sessionId,
    removePurchasedLines,
    removeWishlistItems,
  ]);

  if (!props.children) {
    return null;
  }

  const canShowContent = (
    hasCartHydrated &&
    hasWishlistHydrated &&
    (!isFinalizedOrder || isCleanupComplete)
  );

  if (!canShowContent) {
    return (
      <div aria-label="Preparing order confirmation" role="status">
        <CheckoutSuccessSkeleton />
      </div>
    );
  }

  return props.children;
}
