import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckCircle2, Ticket, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getGuestOrderStatusCopy } from '@/app/(store)/orders/[publicId]/guest-order-detail';
import { GuestNotFoundHelp } from '@/app/(store)/orders/[publicId]/guest-not-found-help';
import { ORDER_STATUS_LABELS } from '@/components/account/order-status-badge';
import { formatPrice } from '@/lib/utils';
import type { ICheckoutSuccess } from '@/interfaces/checkout';
import type { IOrderDetail } from '@/interfaces/order';
import { getPublicCheckoutSuccess, isPublicApiNotFoundError } from '@/lib/api/public-storefront';
import {
  CheckoutSuccessChromeReady,
  CheckoutSuccessEffects,
  CheckoutSuccessFinalizing,
  OrderAccessLink,
} from './checkout-success-effects';
import { isCheckoutNotPaidError } from '@/utils/api-errors';
import { createPageMetadata, SHIPPED_WITHIN_TEXT } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Checkout success',
  description: 'Review your PopBox Studio checkout confirmation and next steps.',
  path: '/checkout/success',
  noIndex: true,
});

function normalizeSessionId(sessionId: string | string[] | undefined) {
  if (Array.isArray(sessionId)) {
    return sessionId[0] ?? null;
  }

  return sessionId ?? null;
}

/** Opened without the link Stripe sends shoppers back with, such as from a bookmark or browser history. */
function CheckoutSessionMissingState() {
  return (
    <div className="container mx-auto flex flex-col items-center px-4 py-32 text-center">
      <h1 className="mb-4 text-3xl font-bold text-foreground">Looking for your order?</h1>
      <GuestNotFoundHelp
        signedOutMessage="This page only opens right after checkout. If you placed an order, open it from the link in your confirmation email, or sign in if you ordered with an account."
        signedInMessage="This page only opens right after checkout. Orders placed with your account are in your order history. For a guest order, open the link in your confirmation email."
        accountHref="/account/orders"
        accountLabel="View your orders"
      />
    </div>
  );
}

function CheckoutSuccessRecoveryState(props: { sessionId: string }) {
  return (
    <div className="container mx-auto flex flex-col items-center px-4 py-32 text-center">
      <CheckoutSuccessChromeReady sessionId={props.sessionId} />
      <h1 className="mb-4 text-3xl font-bold text-foreground">Order Details Unavailable</h1>
      <p className="mb-8 max-w-xl text-muted-foreground">
        We couldn’t confirm your checkout status yet. Please refresh this page or contact support before trying to pay again.
      </p>
      <div className="flex flex-col gap-4 sm:flex-row">
        <Button asChild size="lg" className="rounded-full">
          <Link href="/contact">Contact Support</Link>
        </Button>
        <Button asChild variant="outline" size="lg" className="rounded-full">
          <Link href="/">Continue Shopping</Link>
        </Button>
      </div>
    </div>
  );
}

function CheckoutNotPaidState(props: { sessionId: string }) {
  return (
    <div className="container mx-auto flex flex-col items-center px-4 py-32 text-center">
      <CheckoutSuccessChromeReady sessionId={props.sessionId} />
      <h1 className="mb-4 text-3xl font-bold text-foreground">Payment not received</h1>
      <p className="mb-8 max-w-xl text-muted-foreground">
        We haven’t received a payment for this checkout. If you just paid, wait a moment and refresh this page.
        If your bank shows a charge, <Link href="/contact" className="underline underline-offset-4">contact us</Link> before paying again.
      </p>
      <div className="flex flex-col gap-4 sm:flex-row">
        <Button asChild size="lg" className="rounded-full">
          <Link href="/cart">Back to Cart</Link>
        </Button>
        <Button asChild variant="outline" size="lg" className="rounded-full">
          <a href={`/checkout/success?session_id=${encodeURIComponent(props.sessionId)}`}>Refresh</a>
        </Button>
      </div>
    </div>
  );
}

function CheckoutSuccessPendingState(props: { isPaid: boolean; message: string; sessionId: string }) {
  return (
    <div className="container mx-auto flex flex-col items-center px-4 py-32 text-center">
      <CheckoutSuccessChromeReady sessionId={props.sessionId} />
      <CheckoutSuccessFinalizing isPaid={props.isPaid} message={props.message} sessionId={props.sessionId} />
    </div>
  );
}

function CheckoutLoadErrorState(props: { error: unknown; sessionId: string }) {
  if (isCheckoutNotPaidError(props.error)) {
    return <CheckoutNotPaidState sessionId={props.sessionId} />;
  }

  // An unknown session never turns into an order. Anything else is worth trying again.
  if (isPublicApiNotFoundError(props.error)) {
    return <CheckoutSuccessRecoveryState sessionId={props.sessionId} />;
  }

  return (
    <CheckoutSuccessPendingState
      isPaid={false}
      message="We couldn’t load your order yet, so we’re trying again. Please don’t pay again while we check."
      sessionId={props.sessionId}
    />
  );
}

function isAwaitingShipment(order: IOrderDetail) {
  return order.status === 'paid' || order.status === 'packed';
}

function getSuccessCopy(order: IOrderDetail, needsAttention: boolean) {
  if (needsAttention) {
    return {
      title: 'Payment Received',
      body: `Order ${order.publicId} requires a review before fulfillment. You do not need to pay again; please contact support if you need assistance.`,
    };
  }

  // Opened again later, this page says the same as the order page. Only that one has the tracking details.
  if (!isAwaitingShipment(order)) {
    const copy = getGuestOrderStatusCopy(order.status);
    return order.status === 'shipped'
      ? { ...copy, body: 'Your order has shipped. Open your order details for tracking when the carrier provides it.' }
      : copy;
  }

  const email = order.customer?.email;
  return {
    title: 'Order Confirmed!',
    body: email
      ? `Thank you for your purchase. We’ll email your confirmation to ${email}, with a link back to this order.`
      : 'Thank you for your purchase. We’ll email your confirmation, with a link back to this order.',
  };
}

function OrderDetailsCard({ order, needsAttention }: { order: IOrderDetail; needsAttention: boolean }) {
  const itemCount = order.items.reduce((acc: number, item) => acc + item.quantity, 0);
  const shipTo = [order.shippingAddress?.city, order.shippingAddress?.province].filter(Boolean).join(', ');

  return (
    <div className="mb-8 w-full rounded-2xl border border-border/50 bg-card p-6 text-left shadow-sm md:p-8">
      <h2 className="mb-4 border-b border-border/50 pb-4 text-lg font-semibold">Order Details</h2>
      <div className="grid grid-cols-2 gap-y-4 text-sm">
        <div className="text-muted-foreground">Order Number</div>
        <div className="text-right font-medium text-foreground">{order.publicId}</div>

        <div className="text-muted-foreground">Status</div>
        <div className="text-right font-medium text-foreground">{ORDER_STATUS_LABELS[order.status]}</div>

        <div className="text-muted-foreground">Items</div>
        <div className="text-right font-medium text-foreground">{itemCount}</div>

        <div className="text-muted-foreground">Total charged</div>
        <div className="text-right font-medium text-foreground">
          {formatPrice(order.totalCents, order.currency)}
        </div>

        {shipTo && order.status !== 'refunded' ? (
          <>
            <div className="text-muted-foreground">Ships to</div>
            <div className="text-right font-medium text-foreground">{shipTo}</div>
          </>
        ) : null}
      </div>
      {needsAttention || !isAwaitingShipment(order) ? null : (
        <p className="mt-5 border-t border-border/50 pt-4 text-sm text-muted-foreground">
          Your order will be {SHIPPED_WITHIN_TEXT}. We’ll email you as soon as it ships.
        </p>
      )}
    </div>
  );
}

export default async function CheckoutSuccessPage(props: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const searchParams = await props.searchParams;
  const sessionId = normalizeSessionId(searchParams.session_id);

  if (!sessionId) {
    return <CheckoutSessionMissingState />;
  }

  let successData: ICheckoutSuccess;

  try {
    successData = await getPublicCheckoutSuccess(sessionId);
  } catch (error) {
    return <CheckoutLoadErrorState error={error} sessionId={sessionId} />;
  }

  if (successData.pending) {
    return <CheckoutSuccessPendingState isPaid message={successData.message} sessionId={sessionId} />;
  }

  const { order } = successData;

  if (!order) {
    return <CheckoutSuccessRecoveryState sessionId={sessionId} />;
  }

  const needsAttention = successData.needsAttention || order.status === 'paid_needs_attention';
  const isRefunded = order.status === 'refunded';
  const canRevealTickets = Boolean(order.tickets?.length) && !needsAttention && !isRefunded;
  const copy = getSuccessCopy(order, needsAttention);
  const StatusIcon = isRefunded ? Undo2 : CheckCircle2;
  const publicOrderUrl = `/orders/${order.publicId}`;
  const publicTicketsUrl = `/orders/${order.publicId}/tickets`;

  return (
    <CheckoutSuccessEffects sessionId={sessionId} order={order}>
      <div className="container mx-auto flex max-w-3xl flex-col items-center px-4 py-20 text-center">
        <div className="mb-8 flex h-20 w-20 items-center justify-center rounded-full bg-accent text-primary shadow-sm">
          <StatusIcon className="h-10 w-10" />
        </div>

        <h1 className="mb-4 text-4xl font-extrabold tracking-tight text-foreground md:text-5xl">
          {copy.title}
        </h1>

        <p className="mb-8 max-w-xl text-xl leading-relaxed text-muted-foreground">
          {copy.body}
        </p>

        <OrderDetailsCard order={order} needsAttention={needsAttention} />

        <div className="flex w-full flex-col justify-center gap-4 sm:flex-row">
          {canRevealTickets ? (
            <Button asChild size="lg" className="h-14 rounded-xl px-8 text-lg font-semibold">
              <OrderAccessLink href={publicTicketsUrl} sessionId={sessionId}>
                <Ticket className="mr-2 h-5 w-5" />
                Reveal My Tickets!
              </OrderAccessLink>
            </Button>
          ) : (
            <Button asChild size="lg" className="h-14 rounded-xl px-8 text-lg font-semibold">
              <OrderAccessLink href={publicOrderUrl} sessionId={sessionId}>View Order Details</OrderAccessLink>
            </Button>
          )}
          <Button asChild variant="outline" size="lg" className="h-14 rounded-xl border-border px-8 text-lg font-semibold hover:bg-muted">
            <Link href={needsAttention ? '/contact' : '/'}>{needsAttention ? 'Contact Support' : 'Continue Shopping'}</Link>
          </Button>
        </div>

        {canRevealTickets ? (
          <OrderAccessLink
            href={publicOrderUrl}
            sessionId={sessionId}
            className="mt-6 text-sm font-medium text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
          >
            View order details
          </OrderAccessLink>
        ) : null}
      </div>
    </CheckoutSuccessEffects>
  );
}
