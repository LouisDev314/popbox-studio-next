import type { productType } from './product';
import type { IOrderStatus } from './order';

export interface IOverviewSalesChannel {
  orderCount: number;
  netCents: number;
}

export interface IOverviewSales {
  online: IOverviewSalesChannel;
  event: IOverviewSalesChannel;
}

export interface IOverviewOrder {
  id: string;
  publicId: string;
  status: IOrderStatus;
  totalCents: number;
  currency: string;
  paidAt: string | null;
  customerName: string | null;
  shippingAddressReviewRequired: boolean;
  attentionMessage: string | null;
}

export interface IOverviewStockItem {
  productId: string;
  name: string;
  variantName: string | null;
  productType: productType;
  available: number;
}

/** At most 10 items; `count` is the full number. */
export interface IOverviewList<Item> {
  count: number;
  items: Item[];
}

export interface IAdminOverview {
  currency: string;
  sales: {
    last7Days: IOverviewSales;
    last30Days: IOverviewSales;
  };
  ordersToShip: IOverviewList<IOverviewOrder>;
  ordersNeedingAttention: IOverviewList<IOverviewOrder>;
  soldOut: IOverviewList<IOverviewStockItem>;
  lowStock: IOverviewList<IOverviewStockItem>;
}
