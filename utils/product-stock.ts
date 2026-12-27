import { type IKujiPrize, type IKujiTicketSummary, type IProduct, type IProductCard } from '@/interfaces/product';
import { isLastOnePrizeTier } from '@/lib/kuji-prize-codes';

type TProductStockLike = Pick<IProductCard, 'inventory' | 'productType' | 'ticketSummary'> & {
  isSoldOut?: boolean;
  kujiPrizes?: IKujiPrize[];
};

type KujiPrizeLike = Pick<IKujiPrize, 'prizeTier' | 'initialQuantity' | 'remainingQuantity'>;

export type InventoryStatus = 'sold_out' | 'low_stock' | 'in_stock';

interface IProductInventoryState {
  availableStock: number;
  hasInventoryData: boolean;
  isKuji: boolean;
  status: InventoryStatus;
}

export const MAX_IN_CART_MESSAGE = 'You already have the maximum available quantity in your cart.';

/** Per-line cap shared with the backend (`CHECKOUT_MAX_ITEM_QUANTITY`) and the checkout request schema. */
export const MAX_CART_LINE_QUANTITY = 20;

function normalizeTicketCount(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, value);
}

function createKujiTicketSummary(
  remainingTickets: number,
  totalTickets: number,
): IKujiTicketSummary {
  const normalizedTotalTickets = normalizeTicketCount(totalTickets);
  const normalizedRemainingTickets = Math.min(
    normalizeTicketCount(remainingTickets),
    normalizedTotalTickets,
  );

  return {
    remainingTickets: normalizedRemainingTickets,
    totalTickets: normalizedTotalTickets,
  };
}

export function isKujiProduct(product: Pick<IProductCard, 'productType'>): boolean {
  return product.productType === 'kuji';
}

export function getAvailableStock(product: Pick<IProductCard, 'inventory'>): number {
  if (!product.inventory) {
    return 0;
  }

  return Math.max(0, product.inventory.onHand - product.inventory.reserved);
}

export function getProductInventoryState(
  product: Pick<IProductCard, 'inventory' | 'productType'> & { isSoldOut?: boolean },
): IProductInventoryState {
  const isKuji = isKujiProduct(product);

  if (!isKuji) {
    const isSoldOut = product.isSoldOut === true;

    return {
      availableStock: isSoldOut ? 0 : 20,
      hasInventoryData: true,
      isKuji: false,
      status: isSoldOut ? 'sold_out' : 'in_stock',
    };
  }

  if (!product.inventory) {
    return {
      availableStock: 0,
      hasInventoryData: false,
      isKuji,
      status: 'in_stock',
    };
  }

  const availableStock = getAvailableStock(product);
  const lowStockThreshold = Math.max(0, product.inventory.lowStockThreshold);
  const status = availableStock <= 0
    ? 'sold_out'
    : lowStockThreshold > 0 && availableStock <= lowStockThreshold
      ? 'low_stock'
      : 'in_stock';

  return {
    availableStock,
    hasInventoryData: true,
    isKuji,
    status,
  };
}

export function getProductInventoryStatusLabel(product: TProductStockLike): string | null {
  const inventoryState = getProductInventoryState(product);

  if (!inventoryState.hasInventoryData) {
    return null;
  }

  if (inventoryState.status === 'sold_out') {
    return 'Sold Out';
  }

  if (inventoryState.isKuji) {
    const ticketSummary = getProductKujiTicketSummary(product);

    if (ticketSummary) {
      return formatKujiTicketSummaryLabel(ticketSummary);
    }

    const ticketLabel = `${inventoryState.availableStock} ticket${inventoryState.availableStock === 1 ? '' : 's'} left`;
    return inventoryState.status === 'low_stock' ? `${ticketLabel}` : ticketLabel;
  }

  return inventoryState.status === 'low_stock' ? 'Low in Stock' : 'Stock Available';
}

export function isLastOnePrize(prizeTier: string): boolean {
  return isLastOnePrizeTier(prizeTier);
}

export function getKujiTicketSummary(prizes: KujiPrizeLike[]): IKujiTicketSummary {
  return prizes.reduce<IKujiTicketSummary>((summary, prize) => {
    if (isLastOnePrize(prize.prizeTier)) {
      return summary;
    }

    return createKujiTicketSummary(
      summary.remainingTickets + normalizeTicketCount(prize.remainingQuantity),
      summary.totalTickets + normalizeTicketCount(prize.initialQuantity),
    );
  }, createKujiTicketSummary(0, 0));
}

export function getProductKujiTicketSummary(product: TProductStockLike): IKujiTicketSummary | null {
  if (!isKujiProduct(product)) {
    return null;
  }

  if (product.ticketSummary) {
    return createKujiTicketSummary(
      product.ticketSummary.remainingTickets,
      product.ticketSummary.totalTickets,
    );
  }

  if (Array.isArray(product.kujiPrizes) && product.kujiPrizes.length > 0) {
    return getKujiTicketSummary(product.kujiPrizes);
  }

  return null;
}

export function formatKujiTicketSummaryLabel(summary: IKujiTicketSummary): string {
  return `Remaining: ${summary.remainingTickets}/${summary.totalTickets} tickets`;
}

export function getKujiSellableQuantity(product: TProductStockLike): number | null {
  if (!isKujiProduct(product)) {
    return null;
  }

  if (Array.isArray(product.kujiPrizes) && product.kujiPrizes.length > 0) {
    const { remainingTickets } = getKujiTicketSummary(product.kujiPrizes);

    // A ticket another shopper is paying for is still in the draw, but can't be bought.
    return product.inventory ? Math.min(remainingTickets, getAvailableStock(product)) : remainingTickets;
  }

  return getAvailableStock(product);
}

export function getProductSellableQuantity(product: TProductStockLike): number {
  if (isKujiProduct(product)) {
    return getKujiSellableQuantity(product) ?? 0;
  }

  return product.isSoldOut ? 0 : 20;
}

/** True when nothing about this product can be bought: no Kuji tickets left, or no variant in stock. */
export function isProductSoldOut(product: TProductStockLike & Pick<IProduct, 'variants'>): boolean {
  return isKujiProduct(product)
    ? getProductSellableQuantity(product) <= 0
    : !product.variants?.some((variant) => variant.isAvailable);
}

/** How many of this product one cart line may hold: what's sellable, never more than the per-line cap. */
export function getProductCartQuantityLimit(product: TProductStockLike): number {
  return Math.min(getProductSellableQuantity(product), MAX_CART_LINE_QUANTITY);
}

/** True when the per-line cap, not remaining stock, is what stops the shopper adding more. */
export function isOrderLineLimitBinding(product: TProductStockLike): boolean {
  return getProductSellableQuantity(product) > MAX_CART_LINE_QUANTITY;
}

export function getOrderLineLimitMessage(product: Pick<IProductCard, 'productType'>): string {
  return isKujiProduct(product)
    ? `Up to ${MAX_CART_LINE_QUANTITY} tickets per order.`
    : `Up to ${MAX_CART_LINE_QUANTITY} per order.`;
}

export function getOrderLineFullMessage(product: Pick<IProductCard, 'productType'>): string {
  return isKujiProduct(product)
    ? `Your cart has ${MAX_CART_LINE_QUANTITY} tickets, the most one order can hold.`
    : `Your cart has ${MAX_CART_LINE_QUANTITY}, the most one order can hold.`;
}

export function getRemainingQuantityMessage(product: Pick<IProductCard, 'productType'>, quantity: number): string {
  if (isKujiProduct(product)) {
    return `${quantity} ticket${quantity === 1 ? '' : 's'} left.`;
  }

  return `${quantity} left.`;
}

export function getProductSoldOutMessage(product: Pick<IProductCard, 'productType'>): string {
  if (isKujiProduct(product)) {
    return 'This kuji is sold out.';
  }

  return 'This product is sold out.';
}

export function getProductCartLimitMessage(product: TProductStockLike, quantity: number): string | null {
  const sellableQuantity = getProductSellableQuantity(product);

  if (quantity < getProductCartQuantityLimit(product)) {
    return null;
  }

  if (sellableQuantity <= 0) {
    return getProductSoldOutMessage(product);
  }

  if (isOrderLineLimitBinding(product)) {
    return getOrderLineLimitMessage(product);
  }

  if (quantity > sellableQuantity) {
    return getRemainingQuantityMessage(product, sellableQuantity);
  }

  return MAX_IN_CART_MESSAGE;
}

/** The most one cart line can hold. A variant's stock isn't in the cart, so checkout confirms it. */
export function getCartLineMaxQuantity(product: TProductStockLike): number {
  return isKujiProduct(product) ? getProductCartQuantityLimit(product) : MAX_CART_LINE_QUANTITY;
}

export function getCartLineLimitMessage(product: TProductStockLike, quantity: number): string | null {
  if (isKujiProduct(product)) {
    return getProductCartLimitMessage(product, quantity);
  }

  return quantity >= MAX_CART_LINE_QUANTITY
    ? 'Maximum quantity reached. Exact availability is confirmed at checkout.'
    : null;
}
