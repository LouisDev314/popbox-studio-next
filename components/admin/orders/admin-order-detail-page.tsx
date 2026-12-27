'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AxiosError, HttpStatusCode } from 'axios';
import { AlertTriangle, ArrowLeft, Mail, Package, PackageCheck, RefreshCw, Truck, XCircle } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import QueryConfigs from '@/configs/api/query-config';
import MutationConfigs from '@/configs/api/mutation-config';
import useCustomizeQuery from '@/hooks/use-customize-query';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import { IBaseApiResponse } from '@/interfaces/api-response';
import { formatPrice } from '@/lib/utils';
import { getAdminPrizeTierLabel } from '@/lib/kuji-prize-codes';
import { Button } from '@/components/ui/button';
import { ErrorAlert } from '@/components/ui/error-alert';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import {
  IAdminOrderDetail,
  IAdminPaymentRecoveryError,
  IAdminPaymentRecoveryResponse,
  IOrderStatus,
  IShipment,
  type ShippingAddressReviewReason,
} from '@/interfaces/order';
import LastOnePrizeBadge from '@/components/admin/orders/last-one-prize-badge';
import {
  buildShipmentUpdatePayload,
  getAdminOrderId,
  getVisitSourceLabel,
  isInvalidTrackingUrl,
  normalizeTrackingUrl,
  type IShipmentFormValues,
} from '@/utils/admin-order';
import { adminOrderKeys } from '@/lib/admin-query-keys';
import { AdminLoadError } from '@/components/admin/admin-load-error';
import { AdminDetailSkeleton } from '@/components/admin/admin-skeletons';
import { ADMIN_TEXT_LIMITS } from '@/utils/admin';
import { formatLocalDate } from '@/utils/store-date';

const REVIEW_REASONS: Record<ShippingAddressReviewReason, string> = {
  customer_confirmed: 'Customer confirmed the exact address',
  carrier_verified: 'Carrier verified the exact address',
};

const STATUS_CONFIG: Record<IOrderStatus, { label: string; bg: string; text: string }> = {
  pending_payment: { label: 'Pending Payment', bg: 'bg-accent', text: 'text-foreground' },
  paid: { label: 'Paid', bg: 'bg-primary/10', text: 'text-primary-strong' },
  packed: { label: 'Packed', bg: 'bg-muted', text: 'text-foreground' },
  shipped: { label: 'Shipped', bg: 'border border-border/60 bg-card', text: 'text-foreground' },
  delivered: { label: 'Delivered', bg: 'bg-emerald-50', text: 'text-emerald-700' },
  cancelled: { label: 'Cancelled', bg: 'bg-muted', text: 'text-muted-foreground' },
  refunded: { label: 'Refunded', bg: 'bg-muted', text: 'text-muted-foreground' },
  paid_needs_attention: { label: 'Needs Attention', bg: 'bg-primary/15', text: 'text-primary-strong' },
  expired: { label: 'Expired', bg: 'bg-muted', text: 'text-muted-foreground' },
};

type ShipmentActionMode = 'ship' | 'edit';

const DELIVERABLE_ORDER_STATUSES = new Set<IOrderStatus>(['paid', 'packed', 'shipped']);
const SHIPMENT_EDITABLE_STATUSES = new Set<IOrderStatus>(['shipped', 'delivered']);
// Same list as the backend: other orders have no payment to confirm.
const CONFIRMATION_EMAIL_STATUSES = new Set<IOrderStatus>(['paid', 'packed', 'shipped', 'delivered', 'refunded']);

function createShipmentForm(shipment: IShipment | null): IShipmentFormValues {
  return {
    carrierName: shipment?.carrierName || '',
    trackingNumber: shipment?.trackingNumber || '',
    trackingUrl: normalizeTrackingUrl(shipment?.trackingUrl) ?? shipment?.trackingUrl ?? '',
  };
}

function StatusBadge({ status, event }: { status: IOrderStatus; event?: IAdminOrderDetail['event'] }) {
  if (event?.completedAt) {
    return <span className="text-sm font-medium text-emerald-700">Completed</span>;
  }
  const config = STATUS_CONFIG[status] || { label: status, bg: 'bg-muted', text: 'text-foreground' };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium tracking-wide ${config.bg} ${config.text}`}>
      {config.label}
    </span>
  );
}

type OrderActionFeedback = {
  type: 'error' | 'info' | 'success';
  message: string;
};

function getResendConfirmationErrorMessage(error: AxiosError<IBaseApiResponse>): string {
  const responseStatus = error.response?.status;
  const responseMessage = error.response?.data?.message?.trim();

  if (responseMessage) {
    return responseMessage;
  }

  switch (responseStatus) {
    case HttpStatusCode.NotFound:
      return 'Order not found.';
    case HttpStatusCode.Conflict:
      return 'This order is not eligible for a confirmation email resend.';
    case HttpStatusCode.UnprocessableEntity:
      return 'This order is missing a valid customer email address.';
    case HttpStatusCode.BadGateway:
    case HttpStatusCode.ServiceUnavailable:
      return 'Email delivery is temporarily unavailable. Please try again shortly.';
    default:
      return 'Failed to resend the confirmation email.';
  }
}

function getAdminOrderActionErrorMessage(
  error: AxiosError<IBaseApiResponse>,
  fallbackMessage: string,
): string {
  return error.response?.data?.message?.trim() || fallbackMessage;
}

function getAdminOrderActionSuccessMessage(
  response: IBaseApiResponse,
  fallbackMessage: string,
): string {
  return response.message?.trim() || fallbackMessage;
}

function getPaymentRecoveryErrorMessage(error: AxiosError<IBaseApiResponse>): string {
  const responseMessage = error.response?.data?.message?.trim();
  const errorDetails = error.response?.data?.errors as IAdminPaymentRecoveryError | undefined;

  if (responseMessage) return responseMessage;
  if (errorDetails?.code === 'ORDER_RECOVERY_IN_PROGRESS') {
    return 'This order is already being reconciled. Please retry shortly.';
  }

  return 'Payment reconciliation failed. The order was not changed.';
}

function getPaymentRecoverySuccessFeedback(result: IAdminPaymentRecoveryResponse): OrderActionFeedback {
  switch (result.email.status) {
    case 'sent':
      return { type: 'success', message: 'Payment reconciled successfully. Confirmation email sent.' };
    case 'already_sent':
      return { type: 'success', message: 'Payment reconciled successfully. Confirmation email was already sent.' };
    case 'skipped':
      return { type: 'info', message: 'Payment reconciled successfully. Confirmation email was skipped.' };
    case 'failed':
      return { type: 'error', message: 'Payment reconciled successfully, but the confirmation email failed to send.' };
  }
}

function OrderActionFeedbackBanner({ feedback }: { feedback: OrderActionFeedback }) {
  return (
    <div
      className={`rounded-lg border px-3 py-2 text-sm ${
        feedback.type === 'success'
          ? 'border-primary/20 bg-primary/10 text-foreground'
          : feedback.type === 'info'
            ? 'border-border/40 bg-muted/50 text-foreground'
            : 'border-primary/20 bg-accent text-foreground'
      }`}
      role={feedback.type === 'error' ? 'alert' : 'status'}
    >
      {feedback.message}
    </div>
  );
}

interface IOrderActionButtonsProps {
  order: IAdminOrderDetail;
  addressReviewRequired: boolean;
  isStatusUpdating: boolean;
  isShipmentUpdating: boolean;
  isResendingConfirmation: boolean;
  isRecoveringPayment: boolean;
  isMarkingDelivered: boolean;
  onMarkPacked: () => void;
  onOpenCancel: () => void;
  onOpenShipment: () => void;
  onOpenMarkDelivered: () => void;
  onResendConfirmation: () => void;
  onOpenPaymentRecovery: () => void;
}

function OrderActionButtons({
  order,
  addressReviewRequired,
  isStatusUpdating,
  isShipmentUpdating,
  isResendingConfirmation,
  isRecoveringPayment,
  isMarkingDelivered,
  onMarkPacked,
  onOpenCancel,
  onOpenShipment,
  onOpenMarkDelivered,
  onResendConfirmation,
  onOpenPaymentRecovery,
}: IOrderActionButtonsProps) {
  if (order.event) return null;
  const shipmentActionMode: ShipmentActionMode | null = order.status === 'packed'
    ? 'ship'
    : SHIPMENT_EDITABLE_STATUSES.has(order.status)
      ? 'edit'
      : null;

  return (
    <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:w-auto lg:justify-end">
      {order.status === 'pending_payment' && (
        <Button
          type="button"
          onClick={onOpenCancel}
          disabled={isStatusUpdating}
          variant="outline"
          size="sm"
          className="w-full justify-center gap-1.5 rounded-lg border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground sm:w-auto"
        >
          <XCircle className="h-4 w-4" />
          Cancel order
        </Button>
      )}

      {order.status === 'paid_needs_attention' ? (
        <Button
          type="button"
          onClick={onOpenPaymentRecovery}
          disabled={isRecoveringPayment}
          size="sm"
          className="w-full justify-center gap-1.5 rounded-lg px-4 sm:w-auto"
        >
          <RefreshCw className={`h-4 w-4 ${isRecoveringPayment ? 'animate-spin' : ''}`} />
          {isRecoveringPayment ? 'Reconciling...' : 'Reconcile payment'}
        </Button>
      ) : null}

      {order.status === 'paid' && !addressReviewRequired && (
        <Button
          type="button"
          onClick={onMarkPacked}
          disabled={isStatusUpdating}
          variant="outline"
          size="sm"
          className="w-full justify-center gap-1.5 rounded-lg border-primary/20 bg-primary/10 text-primary-strong hover:bg-primary/15 hover:text-primary-strong sm:w-auto"
        >
          <Package className="h-4 w-4" />
          Mark Packed
        </Button>
      )}

      {CONFIRMATION_EMAIL_STATUSES.has(order.status) ? (
        <Button
          type="button"
          onClick={onResendConfirmation}
          disabled={isResendingConfirmation}
          variant="outline"
          size="sm"
          className="w-full justify-center gap-1.5 rounded-lg border-border bg-card text-foreground hover:bg-muted sm:w-auto"
        >
          <Mail className="h-4 w-4" />
          {isResendingConfirmation ? 'Resending...' : 'Resend confirmation email'}
        </Button>
      ) : null}

      {shipmentActionMode && !addressReviewRequired ? (
        <Button
          type="button"
          onClick={onOpenShipment}
          disabled={isShipmentUpdating}
          variant={shipmentActionMode === 'ship' ? 'default' : 'outline'}
          size="sm"
          className={shipmentActionMode === 'ship'
            ? 'w-full justify-center gap-1.5 rounded-lg px-4 sm:w-auto'
            : 'w-full justify-center gap-1.5 rounded-lg border-border bg-card px-4 text-foreground hover:bg-muted sm:w-auto'}
        >
          <Truck className="h-4 w-4" />
          {shipmentActionMode === 'ship' ? 'Ship Order' : 'Edit Shipment'}
        </Button>
      ) : null}

      {DELIVERABLE_ORDER_STATUSES.has(order.status) && !addressReviewRequired ? (
        <Button
          type="button"
          onClick={onOpenMarkDelivered}
          disabled={isMarkingDelivered}
          variant="outline"
          size="sm"
          className="w-full justify-center gap-1.5 rounded-lg border-emerald-200 bg-emerald-50 px-4 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800 sm:w-auto"
        >
          <PackageCheck className="h-4 w-4" />
          Mark Delivered
        </Button>
      ) : null}
    </div>
  );
}

interface IPaymentRecoveryDialogProps {
  isOpen: boolean;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

function PaymentRecoveryDialog({ isOpen, isPending, onOpenChange, onConfirm }: IPaymentRecoveryDialogProps) {
  const title = 'Reconcile payment?';

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent title={title} className="rounded-2xl border-border/50 bg-card p-4 sm:max-w-md sm:p-6">
        <DialogHeader>
          <div className="text-xl font-semibold text-foreground">{title}</div>
        </DialogHeader>
        <DialogDescription className="text-sm leading-6 text-muted-foreground">
          This verifies the payment with Stripe and completes any missing order finalization. Continue only after reviewing the attention details.
        </DialogDescription>
        <DialogFooter className="mt-6 flex-col-reverse gap-2 border-t border-border/20 pt-4 sm:flex-row">
          <Button type="button" variant="secondary" disabled={isPending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={isPending} onClick={onConfirm}>
            {isPending ? 'Reconciling...' : 'Confirm reconciliation'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface ICancelOrderDialogProps {
  orderNumber: string;
  isOpen: boolean;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

function CancelOrderDialog({ orderNumber, isOpen, isPending, onOpenChange, onConfirm }: ICancelOrderDialogProps) {
  const title = 'Cancel this order?';

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent title={title} className="rounded-2xl border-border/50 bg-card p-4 sm:max-w-md sm:p-6">
        <DialogHeader>
          <div className="text-xl font-semibold text-foreground">{title}</div>
        </DialogHeader>
        <DialogDescription className="text-sm leading-6 text-muted-foreground">
          Order <span className="break-all font-medium text-foreground">#{orderNumber}</span> has not been paid.
          {' '}Cancelling closes the customer&apos;s payment page and puts the reserved stock back on sale. It can&apos;t be undone.
        </DialogDescription>
        <DialogFooter className="mt-6 flex-col-reverse gap-2 border-t border-border/20 pt-4 sm:flex-row">
          <Button type="button" variant="secondary" disabled={isPending} onClick={() => onOpenChange(false)}>
            Keep order
          </Button>
          <Button type="button" variant="destructive" disabled={isPending} onClick={onConfirm}>
            {isPending ? 'Cancelling...' : 'Cancel order'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface IMarkDeliveredDialogProps {
  order: IAdminOrderDetail;
  isOpen: boolean;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

function MarkDeliveredDialog({ order, isOpen, isPending, onOpenChange, onConfirm }: IMarkDeliveredDialogProps) {
  const title = 'Mark order as delivered?';
  const address = order.shippingAddress;
  const hasTracking = Boolean(order.shipment?.trackingNumber);

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent title={title} className="rounded-2xl border-border/50 bg-card p-4 sm:max-w-md sm:p-6">
        <DialogHeader>
          <div className="text-xl font-semibold text-foreground">{title}</div>
        </DialogHeader>
        <DialogDescription className="text-sm leading-6 text-muted-foreground">
          {hasTracking
            ? 'Confirm the carrier delivered this order.'
            : 'Confirm you handed this order to the customer.'}
          {' '}This emails the customer a delivery thank-you and can&apos;t be undone.
        </DialogDescription>
        <dl className="mt-4 space-y-3 rounded-xl border border-border/40 bg-muted/30 p-4 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Order</dt>
            <dd className="break-all font-medium text-foreground">#{order.publicId}</dd>
          </div>
          {address ? (
            <div>
              <dt className="text-xs text-muted-foreground">Deliver to</dt>
              <dd className="break-words text-foreground">
                <p className="font-medium">{address.fullName ?? address.name}</p>
                <p>{address.line1}{address.line2 ? `, ${address.line2}` : ''}</p>
                <p>{address.city}, {address.state ?? address.province} {address.postalCode}</p>
              </dd>
            </div>
          ) : null}
        </dl>
        <DialogFooter className="mt-6 flex-col-reverse gap-2 border-t border-border/20 pt-4 sm:flex-row">
          <Button type="button" variant="secondary" disabled={isPending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={isPending} onClick={onConfirm}>
            {isPending ? 'Marking delivered...' : 'Mark delivered'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OrderItemImage({
  imageUrl,
  altText,
  productName,
}: {
  imageUrl: string | null;
  altText: string | null;
  productName: string;
}) {
  if (!imageUrl) {
    return (
      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-border/50 bg-muted text-xs font-semibold text-muted-foreground">
        No Img
      </div>
    );
  }

  return (
    <Image
      src={imageUrl}
      alt={altText || productName}
      width={64}
      height={64}
      sizes="64px"
      className="h-16 w-16 shrink-0 rounded-lg border border-border/50 bg-muted object-cover"
      unoptimized
    />
  );
}

function variantLabel(name: string | null | undefined, sku: string | null | undefined) {
  const parts = [name && name.trim().toLowerCase() !== 'default' ? name : null, sku].filter(Boolean);
  return parts.join(' · ');
}

function OrderItemsSection({ order }: { order: IAdminOrderDetail }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border/30 bg-card shadow-sm">
      <div className="border-b border-border/30 bg-muted/30 px-4 py-4 sm:px-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">Order Items ({order.items.length})</h2>
      </div>
      <div className="divide-y divide-border/30">
        {order.items.map((item) => (
          <Link
            key={item.id}
            href={`/admin/products/${item.productId}`}
            className="group flex flex-col gap-4 p-4 transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none sm:flex-row sm:p-6"
          >
            <OrderItemImage
              imageUrl={item.imageUrl}
              altText={item.imageAltText}
              productName={item.productName}
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <p className="min-w-0 break-words font-medium text-foreground group-hover:text-primary-strong group-hover:underline">{item.productName}</p>
                <p className="shrink-0 font-medium text-foreground">{formatPrice(item.lineTotalCents, order.currency)}</p>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                <span className="capitalize">{item.productType} Product</span>
                {variantLabel(item.variantName, item.variantSku) ? ` · ${variantLabel(item.variantName, item.variantSku)}` : ''}
              </p>
              <div className="mt-auto flex flex-col gap-2 text-sm sm:flex-row sm:justify-between">
                <p className="text-muted-foreground">{formatPrice(item.unitPriceCents, order.currency)}</p>
                <p className="font-medium text-muted-foreground">Qty: {item.quantity}</p>
              </div>
            </div>
          </Link>
        ))}
      </div>
      <div className="space-y-2 border-t border-border/30 bg-muted/30 p-4 text-sm text-muted-foreground sm:p-6">
        {!order.event && <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p>Subtotal</p>
            <p>{formatPrice(order.subtotalCents, order.currency)}</p>
          </div>
          {order.discountCents > 0 ? (
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p>Discount</p>
              <p>-{formatPrice(order.discountCents, order.currency)}</p>
            </div>
          ) : null}
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p>Shipping</p>
            <p>{formatPrice(order.shippingCents, order.currency)}</p>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p>Tax</p>
            <p>{formatPrice(order.taxCents, order.currency)}</p>
          </div>
        </>}
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-border/30 pt-2 text-base font-semibold text-foreground">
          <p>Total</p>
          <p>{formatPrice(order.totalCents, order.currency)}</p>
        </div>
      </div>
    </div>
  );
}

function OrderTicketsSection({ order }: { order: IAdminOrderDetail }) {
  if (!order.tickets?.length) {
    return null;
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border/30 bg-card shadow-sm">
      <div className="border-b border-border/30 bg-muted/30 px-4 py-4 sm:px-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">Kuji Tickets ({order.tickets.length})</h2>
      </div>
      <div className="divide-y divide-border/30">
        {order.tickets.map((ticket) => (
          <div key={ticket.id} className="flex flex-col gap-3 p-4 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <span className="min-w-0 truncate text-foreground">{ticket.kujiProduct.name}</span>
            </div>
            <div className="min-w-0 break-words text-left sm:text-right">
              {ticket.prize ? (
                <span className="font-semibold text-primary-strong">
                  {ticket.prize.prizeCode} · {getAdminPrizeTierLabel(ticket.prize.prizeTier)}: {ticket.prize.name}
                </span>
              ) : ticket.voidedAt ? (
                <span className="text-red-500">Voided</span>
              ) : (
                <span className="italic text-muted-foreground">Unrevealed</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function UnsentConfirmationNote({ order }: { order: IAdminOrderDetail }) {
  const isWaiting = order.confirmationEmailSentAt === null
    && !order.event
    && order.status !== 'refunded'
    && CONFIRMATION_EMAIL_STATUSES.has(order.status);

  if (!isWaiting) return null;

  return (
    <div className="flex items-start gap-3 rounded-xl border border-[#f6cdb8] bg-[#fff8f4] px-4 py-3 text-sm text-[#7a3b12] shadow-sm">
      <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#b54708]" />
      <p>
        <span className="font-medium">The confirmation email hasn’t been sent.</span>{' '}
        The store keeps trying for 24 hours after payment. After that, use “Resend confirmation email”.
      </p>
    </div>
  );
}

function OrderAttentionSection({ order }: { order: IAdminOrderDetail }) {
  if (order.status !== 'paid_needs_attention' || !order.attention) {
    return null;
  }

  return (
    <section className="rounded-xl border border-[#f6cdb8] bg-[#fff8f4] p-4 text-sm text-[#7a3b12] shadow-sm sm:p-5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#fff3ed] text-[#b54708]">
          <AlertTriangle className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#9a4f16]">Needs attention</h2>
          <p className="mt-2 font-medium text-[#7a3b12]">{order.attention.message}</p>
          <p className="mt-2 text-[#8a4b1f]">{order.attention.actionHint}</p>
          <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-[#f6cdb8] pt-4 sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9a6a43]">Reason code</dt>
              <dd className="mt-1 break-all font-mono text-xs text-[#7a3b12]">{order.attention.reasonCode}</dd>
            </div>
            {order.attention.createdAt ? (
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9a6a43]">Created</dt>
                <dd className="mt-1 text-[#7a3b12]">{new Date(order.attention.createdAt).toLocaleString()}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      </div>
    </section>
  );
}

function getMissingShipmentText(shipment: IShipment | null): string {
  if (shipment?.deliveredAt) return 'Hand delivered';
  return shipment?.shippedAt ? 'Shipped without tracking.' : 'Not shipped yet.';
}

function ShipmentDetailsCard({ shipment }: { shipment: IShipment | null }) {
  const normalizedTrackingUrl = normalizeTrackingUrl(shipment?.trackingUrl);
  const trackingLabel = shipment?.trackingNumber || (normalizedTrackingUrl ? 'Open tracking page' : null);

  return (
    <div className="rounded-xl border border-border/30 bg-card p-4 shadow-sm sm:p-6">
      <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Shipment Details</h2>
      {shipment?.deliveredAt ? (
        <div className="mb-3 space-y-0.5 text-sm">
          <span className="block text-xs text-muted-foreground">Delivered</span>
          <span className="font-medium text-foreground">{formatLocalDate(shipment.deliveredAt)}</span>
        </div>
      ) : null}
      {shipment?.carrierName || trackingLabel ? (
        <div className="space-y-2 text-sm">
          {shipment?.carrierName ? (
            <div>
              <span className="block text-xs text-muted-foreground">Carrier</span>
              <span className="font-medium text-foreground">{shipment.carrierName}</span>
            </div>
          ) : null}
          {trackingLabel ? (
            <div>
              <span className="block text-xs text-muted-foreground">Tracking Number</span>
              {normalizedTrackingUrl ? (
                <a href={normalizedTrackingUrl} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-primary-strong hover:underline">{trackingLabel}</a>
              ) : (
                <span className="break-all font-medium text-foreground">{trackingLabel}</span>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{getMissingShipmentText(shipment)}</p>
      )}
    </div>
  );
}

function VisitSourceCard({ visitSource }: Pick<IAdminOrderDetail, 'visitSource'>) {
  const details = visitSource ? [
    ['Type', visitSource.medium],
    ['Campaign', visitSource.campaign],
    ['Link', visitSource.content],
  ].filter(([, value]) => value) : [];

  return (
    <div className="rounded-xl border border-border/30 bg-card p-4 shadow-sm sm:p-6">
      <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Came from</h2>
      <p className="font-medium text-foreground wrap-anywhere">
        {visitSource ? getVisitSourceLabel(visitSource) : 'Not recorded'}
      </p>
      {details.map(([label, value]) => (
        <p key={label} className="mt-0.5 text-sm text-muted-foreground wrap-anywhere">{label}: {value}</p>
      ))}
      {!visitSource ? (
        <p className="mt-0.5 text-sm text-muted-foreground">
          The shopper didn’t accept analytics, or ordered before this was saved.
        </p>
      ) : null}
      {visitSource?.source === 'direct' ? (
        <p className="mt-0.5 text-sm text-muted-foreground">
          They typed the address, used a bookmark, or came from an app that doesn’t say.
        </p>
      ) : null}
    </div>
  );
}

function OrderSidebar({
  order,
}: {
  order: IAdminOrderDetail;
}) {
  if (order.event) {
    return (
      <section className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm">
        <h2 className="font-semibold">{order.event.name}</h2>
        <p>Event · {order.event.paymentMethod === 'square' ? 'Square' : 'Cash'}</p>
        <p>{order.event.completedAt ? 'Drawing completed' : 'Drawing in progress'}</p>
      </section>
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="rounded-xl border border-border/30 bg-card p-4 shadow-sm sm:p-6">
        <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Customer</h2>
        <p className="break-words font-medium text-foreground">{order.shippingAddress?.fullName}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          <a href={`mailto:${order.customer?.email}`} className="break-all text-primary-strong hover:underline">{order.customer?.email}</a>
        </p>
        {order.customer?.phone && <p className="mt-0.5 text-sm text-muted-foreground">{order.customer?.phone}</p>}
      </div>

      <VisitSourceCard visitSource={order.visitSource} />

      {order.customerNote ? (
        <div className="rounded-xl border border-border/30 bg-card p-4 shadow-sm sm:p-6">
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Customer note</h2>
          <p className="whitespace-pre-wrap text-sm leading-6 text-foreground wrap-anywhere">{order.customerNote}</p>
        </div>
      ) : null}

      <div className="rounded-xl border border-border/30 bg-card p-4 shadow-sm sm:p-6">
        <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Shipping Address</h2>
        {order.shippingAddress ? (
          <div className="space-y-0.5 break-words text-sm text-foreground">
            <p>{order.shippingAddress.fullName ?? order.shippingAddress.name}</p>
            <p>{order.shippingAddress.line1}</p>
            {order.shippingAddress.line2 && <p>{order.shippingAddress.line2}</p>}
            <p>{order.shippingAddress.city}, {order.shippingAddress.state ?? order.shippingAddress.province}, {order.shippingAddress.postalCode}</p>
            <p className="mt-1 uppercase text-muted-foreground/80">{order.shippingAddress.countryCode}</p>
          </div>
        ) : (
          <p className="text-sm italic text-muted-foreground">No physical address required.</p>
        )}
      </div>

      <ShipmentDetailsCard shipment={order.shipment} />
    </div>
  );
}

interface IShipmentFormErrors {
  trackingUrl?: string;
  form?: string;
}

function getShipmentEmailNote(status: IOrderStatus): string {
  if (status === 'packed') return 'The customer is emailed these details when you ship the order.';
  if (status === 'shipped') return 'The customer is emailed the updated details when you save.';
  return 'This order is already delivered, so the customer is not emailed about this change.';
}

interface IShipmentDialogProps {
  isOpen: boolean;
  mode: ShipmentActionMode;
  orderStatus: IOrderStatus;
  shipmentForm: IShipmentFormValues;
  errors: IShipmentFormErrors;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onShipmentFormChange: (form: IShipmentFormValues) => void;
  onSubmit: (e: React.FormEvent) => void;
}

function ShipmentDialog({
  isOpen,
  mode,
  orderStatus,
  shipmentForm,
  errors,
  isPending,
  onOpenChange,
  onShipmentFormChange,
  onSubmit,
}: IShipmentDialogProps) {
  const title = mode === 'ship' ? 'Ship Order' : 'Edit Shipment';
  const submitLabel = mode === 'ship' ? 'Ship Order' : 'Save Shipment';

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        title={title}
        className="max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl border-border/50 bg-card p-4 sm:max-w-md sm:p-6"
      >
        <DialogHeader className="mb-4">
          <div className="text-xl font-semibold text-foreground">{title}</div>
          <DialogDescription className="text-sm text-muted-foreground">{getShipmentEmailNote(orderStatus)}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <ErrorAlert title="Shipment not saved" message={errors.form} />
          <div>
            <label htmlFor="shipment-carrier" className="mb-1.5 block text-sm font-medium text-foreground">Carrier</label>
            <Input
              id="shipment-carrier"
              maxLength={ADMIN_TEXT_LIMITS.carrierName}
              placeholder="e.g. UPS, FedEx, Canada Post"
              value={shipmentForm.carrierName}
              onChange={(e) => onShipmentFormChange({ ...shipmentForm, carrierName: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="shipment-tracking-number" className="mb-1.5 block text-sm font-medium text-foreground">Tracking Number</label>
            <Input
              id="shipment-tracking-number"
              maxLength={ADMIN_TEXT_LIMITS.trackingNumber}
              placeholder="e.g. 1Z9999999999999999"
              value={shipmentForm.trackingNumber}
              onChange={(e) => onShipmentFormChange({ ...shipmentForm, trackingNumber: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="shipment-tracking-url" className="mb-1.5 block text-sm font-medium text-foreground">Tracking URL (Optional)</label>
            <Input
              id="shipment-tracking-url"
              maxLength={ADMIN_TEXT_LIMITS.trackingUrl}
              type="url"
              placeholder="https://..."
              aria-invalid={Boolean(errors.trackingUrl)}
              aria-describedby={errors.trackingUrl ? 'shipment-tracking-url-error' : undefined}
              value={shipmentForm.trackingUrl}
              onChange={(e) => onShipmentFormChange({ ...shipmentForm, trackingUrl: e.target.value })}
            />
            {errors.trackingUrl ? (
              <p id="shipment-tracking-url-error" role="alert" className="mt-1.5 text-sm text-destructive">{errors.trackingUrl}</p>
            ) : null}
          </div>
          <DialogFooter className="mt-6 flex-col-reverse gap-2 border-t border-border/20 pt-4 sm:flex-row">
            <Button
              type="button"
              onClick={() => onOpenChange(false)}
              variant="secondary"
              className="w-full rounded-lg text-muted-foreground sm:w-auto"
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="w-full rounded-lg sm:w-auto"
            >
              {isPending ? 'Saving...' : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminOrderDetailPageClient({ adminOrderId }: { adminOrderId: string }) {
  const queryClient = useQueryClient();
  const [isShipmentDialogOpen, setIsShipmentDialogOpen] = useState(false);
  const [isPaymentRecoveryDialogOpen, setIsPaymentRecoveryDialogOpen] = useState(false);
  const [isMarkDeliveredDialogOpen, setIsMarkDeliveredDialogOpen] = useState(false);
  const [isCancelDialogOpen, setIsCancelDialogOpen] = useState(false);
  const [shipmentForm, setShipmentForm] = useState<IShipmentFormValues>(createShipmentForm(null));
  const [shipmentErrors, setShipmentErrors] = useState<IShipmentFormErrors>({});
  const [reviewReason, setReviewReason] = useState<ShippingAddressReviewReason | ''>('');
  const [actionFeedback, setActionFeedback] = useState<OrderActionFeedback | null>(null);

  const { data: fetchRes, isPending, isFetching, refetch } = useCustomizeQuery<IAdminOrderDetail>({
    queryKey: adminOrderKeys.detail(adminOrderId),
    queryFn: () => QueryConfigs.fetchAdminOrder(adminOrderId),
  });

  const order = fetchRes?.data?.data;
  const addressReview = order?.shippingAddressReview;
  const addressReviewRequired = addressReview?.validationStatus === 'unverified' && !addressReview.reviewedAt;
  const shipmentActionMode: ShipmentActionMode = order?.status === 'packed' ? 'ship' : 'edit';

  const refreshOrderQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: adminOrderKeys.lists() }),
      queryClient.invalidateQueries({ queryKey: adminOrderKeys.detail(adminOrderId), exact: true }),
    ]);
  };

  const resolveAdminOrderId = () => {
    if (!order) {
      setActionFeedback({
        type: 'error',
        message: 'Unable to run the admin action because the order details are unavailable.',
      });
      return null;
    }

    try {
      return getAdminOrderId(order);
    } catch {
      setActionFeedback({
        type: 'error',
        message: 'Unable to run the admin action because the internal order id is missing.',
      });
      return null;
    }
  };

  const { mutation: updateStatus, isPending: isStatusUpdating } = useCustomizeMutation({
    mutationFn: MutationConfigs.updateAdminOrderStatus,
    onSuccess: async (response) => {
      await refreshOrderQueries();
      setIsCancelDialogOpen(false);
      setActionFeedback({
        type: 'success',
        message: getAdminOrderActionSuccessMessage(response.data, 'Order status updated.'),
      });
    },
    onError: (error) => {
      setIsCancelDialogOpen(false);
      setActionFeedback({
        type: 'error',
        message: getAdminOrderActionErrorMessage(error, 'Failed to update order status.'),
      });
      // The order may have moved on, e.g. the customer paid while the dialog was open.
      void refreshOrderQueries();
    },
  });

  const { mutation: markDelivered, isPending: isMarkingDelivered } = useCustomizeMutation({
    mutationFn: MutationConfigs.updateAdminOrderStatus,
    onSuccess: async () => {
      setIsMarkDeliveredDialogOpen(false);
      await refreshOrderQueries();
      setActionFeedback({ type: 'success', message: 'Order marked delivered.' });
    },
    onError: (error) => {
      setIsMarkDeliveredDialogOpen(false);
      setActionFeedback({
        type: 'error',
        message: getAdminOrderActionErrorMessage(error, 'Failed to mark the order delivered.'),
      });
      void refreshOrderQueries();
    },
  });

  const { mutation: updateShipment, isPending: isShipmentUpdating } = useCustomizeMutation({
    mutationFn: MutationConfigs.updateAdminOrderShipment,
    onSuccess: async (response) => {
      await refreshOrderQueries();
      setIsShipmentDialogOpen(false);
      setActionFeedback({
        type: 'success',
        message: getAdminOrderActionSuccessMessage(
          response.data,
          shipmentActionMode === 'ship' ? 'Order shipped.' : 'Shipment updated.',
        ),
      });
    },
    onError: (error) => {
      setShipmentErrors({ form: getAdminOrderActionErrorMessage(error, 'Failed to update shipment.') });
    },
  });

  const { mutation: resendConfirmation, isPending: isResendingConfirmation } = useCustomizeMutation<void, string>({
    mutationFn: MutationConfigs.resendAdminOrderConfirmation,
    onSuccess: async (response) => {
      setActionFeedback({
        type: 'success',
        message: response.data.message || 'Confirmation email sent successfully.',
      });
      await refreshOrderQueries();
    },
    onError: (error) => {
      setActionFeedback({
        type: 'error',
        message: getResendConfirmationErrorMessage(error),
      });
    },
  });

  const { mutation: recoverPayment, isPending: isRecoveringPayment } = useCustomizeMutation<IAdminPaymentRecoveryResponse, string>({
    mutationFn: MutationConfigs.recoverAdminOrderPayment,
    onSuccess: async (response) => {
      setIsPaymentRecoveryDialogOpen(false);
      setActionFeedback(getPaymentRecoverySuccessFeedback(response.data.data));
      await refreshOrderQueries();
    },
    onError: (error) => {
      setIsPaymentRecoveryDialogOpen(false);
      setActionFeedback({ type: 'error', message: getPaymentRecoveryErrorMessage(error) });
    },
  });

  const { mutation: reviewAddress, isPending: isReviewingAddress } = useCustomizeMutation({
    mutationFn: MutationConfigs.reviewAdminOrderAddress,
    onSuccess: async () => {
      await refreshOrderQueries();
      setActionFeedback({ type: 'success', message: 'Shipping address review recorded.' });
    },
    onError: (error) => setActionFeedback({
      type: 'error', message: getAdminOrderActionErrorMessage(error, 'Failed to review shipping address.'),
    }),
  });

  if (isPending) return <AdminDetailSkeleton label="Loading order details" />;
  if (!order) {
    return (
      <AdminLoadError
        message="This order could not be loaded."
        isRetrying={isFetching}
        onRetry={() => void refetch()}
      />
    );
  }

  const handleUpdateStatus = (newStatus: IOrderStatus) => {
    setActionFeedback(null);
    const nextAdminOrderId = resolveAdminOrderId();

    if (!nextAdminOrderId) {
      return;
    }

    updateStatus({ adminOrderId: nextAdminOrderId, data: { status: newStatus } });
  };

  const handleOpenShipment = () => {
    setShipmentForm(createShipmentForm(order.shipment));
    setShipmentErrors({});
    setIsShipmentDialogOpen(true);
  };

  const handleShipmentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActionFeedback(null);
    setShipmentErrors({});

    if (isInvalidTrackingUrl(shipmentForm.trackingUrl)) {
      setShipmentErrors({ trackingUrl: 'Enter the full tracking link, starting with https://. Or leave it blank.' });
      return;
    }

    const nextAdminOrderId = resolveAdminOrderId();

    if (!nextAdminOrderId) {
      return;
    }

    const shipmentPayload = buildShipmentUpdatePayload(shipmentForm, order.shipment);

    if (Object.keys(shipmentPayload).length === 0) {
      setShipmentErrors({
        form: shipmentActionMode === 'ship'
          ? 'Enter a carrier or tracking details to ship this order.'
          : 'Nothing has changed yet.',
      });
      return;
    }

    updateShipment({
      adminOrderId: nextAdminOrderId,
      data: shipmentPayload,
    });
  };

  const handleResendConfirmation = () => {
    setActionFeedback(null);
    const nextAdminOrderId = resolveAdminOrderId();

    if (!nextAdminOrderId) {
      return;
    }

    resendConfirmation(nextAdminOrderId);
  };

  const handleMarkDelivered = () => {
    setActionFeedback(null);
    const nextAdminOrderId = resolveAdminOrderId();
    if (nextAdminOrderId) markDelivered({ adminOrderId: nextAdminOrderId, data: { status: 'delivered' } });
  };

  const handleRecoverPayment = () => {
    setActionFeedback(null);
    const nextAdminOrderId = resolveAdminOrderId();
    if (nextAdminOrderId) recoverPayment(nextAdminOrderId);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/admin/orders" aria-label="Back to orders" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/50 bg-card text-muted-foreground transition-colors hover:bg-muted">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="break-all text-xl font-semibold tracking-tight text-foreground sm:text-2xl">Order #{order.publicId}</h1>
              <StatusBadge status={order.status} event={order.event} />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{order.placedAt ? new Date(order.placedAt).toLocaleString() : '—'}</p>
          </div>
        </div>

        <div className="flex min-w-0 max-w-full flex-col items-stretch gap-3 lg:items-end">
          <OrderActionButtons
            order={order}
            addressReviewRequired={addressReviewRequired}
            isStatusUpdating={isStatusUpdating}
            isShipmentUpdating={isShipmentUpdating}
            isResendingConfirmation={isResendingConfirmation}
            isRecoveringPayment={isRecoveringPayment}
            isMarkingDelivered={isMarkingDelivered}
            onMarkPacked={() => handleUpdateStatus('packed')}
            onOpenCancel={() => setIsCancelDialogOpen(true)}
            onOpenShipment={handleOpenShipment}
            onOpenMarkDelivered={() => setIsMarkDeliveredDialogOpen(true)}
            onResendConfirmation={handleResendConfirmation}
            onOpenPaymentRecovery={() => setIsPaymentRecoveryDialogOpen(true)}
          />
          {actionFeedback ? <OrderActionFeedbackBanner feedback={actionFeedback} /> : null}
        </div>
      </div>

      <OrderAttentionSection order={order} />
      <UnsentConfirmationNote order={order} />

      {order.includesLastOnePrize ? (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 shadow-sm">
          <LastOnePrizeBadge className="mt-0.5 shrink-0" />
          <p className="font-medium">This order includes the Last One (LO) prize.</p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="min-w-0 space-y-8 lg:col-span-2">
          <OrderItemsSection order={order} />
          <OrderTicketsSection order={order} />
        </div>

        <div className="min-w-0 space-y-4">
          <OrderSidebar order={order} />
          {addressReview?.validationStatus === 'unverified' ? (
            <section className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
              <h2 className="font-semibold">Shipping address review</h2>
              {addressReview.reviewedAt && addressReview.reason ? (
                <>
                  <p>{REVIEW_REASONS[addressReview.reason]}</p>
                  <p className="text-muted-foreground">Reviewed {new Date(addressReview.reviewedAt).toLocaleString()}</p>
                  <p className="break-all text-muted-foreground">Reviewer {addressReview.reviewedBy}</p>
                </>
              ) : (
                <>
                  <p>Verify the saved address before packing or shipping.</p>
                  {order.status === 'paid' ? (
                    <form className="space-y-3" onSubmit={(event) => {
                      event.preventDefault();
                      const id = resolveAdminOrderId();
                      if (id && reviewReason) reviewAddress({ adminOrderId: id, reason: reviewReason });
                    }}>
                      <label className="block" htmlFor="shipping-address-review-reason">Verification reason</label>
                      <select id="shipping-address-review-reason" required value={reviewReason}
                        className="w-full rounded-md border border-border bg-background p-2"
                        onChange={(event) => {
                          const value = event.target.value;
                          setReviewReason(value === 'customer_confirmed' || value === 'carrier_verified' ? value : '');
                        }}>
                        <option value="">Select a reason</option>
                        <option value="customer_confirmed">{REVIEW_REASONS.customer_confirmed}</option>
                        <option value="carrier_verified">{REVIEW_REASONS.carrier_verified}</option>
                      </select>
                      <Button type="submit" disabled={!reviewReason || isReviewingAddress}>Approve saved address</Button>
                    </form>
                  ) : null}
                </>
              )}
            </section>
          ) : null}
        </div>
      </div>

      <ShipmentDialog
        isOpen={isShipmentDialogOpen}
        mode={shipmentActionMode}
        orderStatus={order.status}
        shipmentForm={shipmentForm}
        errors={shipmentErrors}
        isPending={isShipmentUpdating}
        onOpenChange={setIsShipmentDialogOpen}
        onShipmentFormChange={setShipmentForm}
        onSubmit={handleShipmentSubmit}
      />

      <CancelOrderDialog
        orderNumber={order.publicId}
        isOpen={isCancelDialogOpen}
        isPending={isStatusUpdating}
        onOpenChange={setIsCancelDialogOpen}
        onConfirm={() => handleUpdateStatus('cancelled')}
      />

      <MarkDeliveredDialog
        order={order}
        isOpen={isMarkDeliveredDialogOpen}
        isPending={isMarkingDelivered}
        onOpenChange={setIsMarkDeliveredDialogOpen}
        onConfirm={handleMarkDelivered}
      />

      <PaymentRecoveryDialog
        isOpen={isPaymentRecoveryDialogOpen}
        isPending={isRecoveringPayment}
        onOpenChange={setIsPaymentRecoveryDialogOpen}
        onConfirm={handleRecoverPayment}
      />

    </div>
  );
}
