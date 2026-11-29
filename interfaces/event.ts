import type { IGuestTicketView } from './order';
import type { IProduct } from './product';

export type EventPaymentMethod = 'cash' | 'square';
export interface EventSelection {
  productId: string;
  priceOverrideCents: number | null;
}
export interface AdminEvent {
  id: string;
  name: string;
  isActive: boolean;
  products: EventSelection[];
}
export type EventSettings = Omit<AdminEvent, 'id'> & { password?: string; staffPin?: string };
export interface EventCatalog {
  name: string;
  products: IProduct[];
}
export interface EventDraw extends IGuestTicketView {
  publicId: string;
  completedAt: string | null;
  includesLastOnePrize: boolean;
}
export interface EventConfirmation {
  productId: string;
  quantity: number;
  displayedTotalCents: number;
  paymentMethod: EventPaymentMethod;
  pin: string;
}
