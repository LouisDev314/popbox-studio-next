import type { IVisitSource } from './checkout';
import { IKujiPrize } from './product';

export type IOrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refunded'
  | 'paid_needs_attention'
  | 'expired';

export interface IOrderCustomer {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
}

export interface IOrderItem {
  id: string;
  productId: string;
  productName: string;
  productType: string;
  variantId?: string | null;
  variantName?: string | null;
  variantSku?: string | null;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  metadata: Record<string, unknown> | null;
  imageUrl: string | null;
  imageAltText: string | null;
}

export interface IShipment {
  carrierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
}

export interface IOrderAttention {
  reasonCode: string;
  message: string;
  actionHint: string;
  createdAt: string | null;
}

export interface IOrderTicket {
  id: string;
  ticketNumber: string;
  revealedAt: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  prize: Pick<IKujiPrize, 'id' | 'name' | 'description' | 'imageUrl' | 'prizeCode' | 'prizeTier'> | null;
  kujiProduct: {
    id: string;
    name: string;
    slug: string;
    imageUrl: string | null;
    imageAltText: string | null;
  };
  createdAt: string;
}

export interface IOrderDetail {
  id: string;
  publicId: string;
  status: IOrderStatus;
  attention?: IOrderAttention | null;
  customerNote?: string | null;
  includesLastOnePrize?: boolean;
  currency: string;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  shippingCents: number;
  totalCents: number;
  placedAt: string | null;
  paidAt: string | null;
  cancelledAt: string | null;
  refundedAt: string | null;
  shippingAddress: Record<string, string>;
  billingAddress: Record<string, string> | null;
  customer: IOrderCustomer;
  shipment: IShipment | null;
  items: IOrderItem[];
  tickets: IOrderTicket[];
}

export type IGuestOrderDetail = IOrderDetail;

export type ShippingAddressReviewReason = 'customer_confirmed' | 'carrier_verified';

export interface IEventOrder {
  id: string;
  name: string;
  completedAt: string | null;
  paymentMethod: 'cash' | 'square' | null;
}

export interface IAdminOrderDetail extends Omit<IOrderDetail, 'customer' | 'shippingAddress'> {
  customer: IOrderCustomer | null;
  shippingAddress: Record<string, string> | null;
  event?: IEventOrder;
  shippingAddressReview?: {
    validationStatus: 'verified' | 'unverified' | null;
    reviewedAt: string | null;
    reviewedBy: string | null;
    reason: ShippingAddressReviewReason | null;
  };
  customerNote: string | null;
  visitSource?: IVisitSource | null;
  confirmationEmailSentAt?: string | null;
}

export interface IAdminOrderIdentity {
  id: string;
  publicId: string;
}

export interface IGuestTicketView {
  includesLastOnePrize?: boolean;
  tickets: IOrderTicket[];
  revealed: IOrderTicket[];
  unrevealed: IOrderTicket[];
  counts: {
    total: number;
    revealed: number;
    unrevealed: number;
  };
}

interface IAdminOrderListCustomer {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

export interface IAdminOrderListItem {
  id: string;
  publicId: string;
  status: IOrderStatus;
  attention: IOrderAttention | null;
  shippingAddressReviewRequired?: boolean;
  customerNote: string | null;
  visitSource?: IVisitSource | null;
  includesLastOnePrize?: boolean;
  totalCents: number;
  currency: string;
  placedAt: string | null;
  createdAt: string;
  customer: IAdminOrderListCustomer | null;
  event?: IEventOrder;
}

export interface IAdminOrderListResponse {
  items: IAdminOrderListItem[];
  nextCursor: string | null;
}

export interface IAdminOrderStatusUpdate {
  status: IOrderStatus;
}

export interface IAdminOrderShipmentUpdate {
  carrierName?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  shippedAt?: string | null;
  deliveredAt?: string | null;
}

export type IAdminPaymentRecoveryErrorCode =
  | 'ORDER_NOT_FOUND'
  | 'ORDER_NOT_RECOVERABLE'
  | 'ORDER_RECOVERY_IN_PROGRESS'
  | 'STRIPE_SESSION_NOT_FOUND'
  | 'STRIPE_PAYMENT_NOT_PAID'
  | 'STRIPE_PAYMENT_REFUNDED'
  | 'STRIPE_ORDER_METADATA_MISMATCH'
  | 'PAYMENT_AMOUNT_MISMATCH'
  | 'ORDER_FINALIZATION_FAILED';

export interface IAdminPaymentRecoveryResponse {
  order: {
    id: string;
    publicId: string;
    status: 'paid';
  };
  reconciliation: {
    expectedBeforeDiscountCents: number;
    discountCents: number;
    expectedAfterDiscountCents: number;
    stripeAmountTotalCents: number;
    stripeAmountReceivedCents: number;
  };
  finalization: {
    paymentUpdated: boolean;
    reservationsConverted: boolean;
    inventoryUpdated: boolean;
    ticketsCreated: number;
  };
  email: {
    status: 'sent' | 'already_sent' | 'skipped' | 'failed';
  };
}

export interface IAdminPaymentRecoveryError {
  code: IAdminPaymentRecoveryErrorCode;
}
