import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useCheckoutUiStore } from '@/hooks/use-checkout-ui';
import {
  type CartIssueCode,
  type ICartInvalidItem,
  type ICartItem,
  type ICartMigrationNotice,
  type ICartProduct,
  type ICartSummary,
  type ICartVariantSnapshot,
  type IPurchasedLine,
} from '@/interfaces/cart';
import {
  buildCartSummary,
  getCartItemKey,
  getCartLineKey,
} from '@/utils/cart';
import {
  CART_STORAGE_KEY,
  CART_STORAGE_VERSION,
  cartStorage,
  getCartIssueMessage,
  normalizeCartPersistedState,
  validateCartProduct,
} from '@/utils/cart-storage';
import {
  getCartLineMaxQuantity,
  getOrderLineLimitMessage,
  getProductCartQuantityLimit,
  getProductSellableQuantity,
  isOrderLineLimitBinding,
  getProductSoldOutMessage,
  getRemainingQuantityMessage,
  MAX_IN_CART_MESSAGE,
} from '@/utils/product-stock';
import { syncStoreAcrossTabs } from '@/utils/local-storage-persistence';
import { trackAddToCart, trackRemoveFromCart } from '@/lib/analytics';

export interface ICartActionResult {
  message: string | null;
  success: boolean;
}

const CHECKOUT_LOCKED_ACTION_RESULT: ICartActionResult = {
  message: null,
  success: false,
};

function isCartInteractionLocked(): boolean {
  return useCheckoutUiStore.getState().isCheckingOut;
}

function clearCheckoutError(): void {
  useCheckoutUiStore.getState().clearCheckoutError();
}

export interface IRemovedCartLines {
  invalidItems: ICartInvalidItem[];
  lines: { index: number; item: ICartItem }[];
}

interface ICartStore {
  invalidItems: ICartInvalidItem[];
  items: ICartItem[];
  migrationNotice: ICartMigrationNotice | null;
  hasHydrated: boolean;
  setHasHydrated: (value: boolean) => void;
  addItem: (
    product: ICartProduct,
    quantity?: number,
    variant?: ICartVariantSnapshot | null,
  ) => ICartActionResult;
  dismissMigrationNotice: () => void;
  removeItem: (cartItemId: string) => void;
  /** Puts just-removed lines back where they were (the cart's Undo), except those added again since. */
  restoreLines: (removed: IRemovedCartLines) => void;
  removeInvalidItem: (cartItemId: string) => void;
  /** Takes bought items out of the cart. More of the same item, added after paying, stays. */
  removePurchasedLines: (lines: IPurchasedLine[]) => void;
  updateQuantity: (cartItemId: string, quantity: number) => ICartActionResult;
  clearCart: () => void;
  getCartSummary: () => ICartSummary;
}

function normalizeQuantity(quantity: number): number {
  if (!Number.isFinite(quantity)) {
    return 1;
  }

  return Math.max(1, Math.floor(quantity));
}

function getAddErrorMessage(product: ICartProduct, currentQuantity: number): string {
  const sellableQuantity = getProductSellableQuantity(product);

  if (sellableQuantity <= 0) {
    return getProductSoldOutMessage(product);
  }

  if (isOrderLineLimitBinding(product)) {
    return getOrderLineLimitMessage(product);
  }

  if (currentQuantity >= sellableQuantity) {
    return MAX_IN_CART_MESSAGE;
  }

  return getRemainingQuantityMessage(product, sellableQuantity - currentQuantity);
}

function getUpdateErrorMessage(product: ICartProduct, currentQuantity: number): string {
  const sellableQuantity = getProductSellableQuantity(product);

  if (sellableQuantity <= 0) {
    return getProductSoldOutMessage(product);
  }

  if (isOrderLineLimitBinding(product)) {
    return getOrderLineLimitMessage(product);
  }

  if (currentQuantity >= sellableQuantity) {
    return MAX_IN_CART_MESSAGE;
  }

  return getRemainingQuantityMessage(product, sellableQuantity);
}

function inferProductIssueCode(product: unknown): CartIssueCode {
  const parsedProduct = validateCartProduct(product);

  if (parsedProduct.success) {
    return 'invalid_cart_item';
  }

  return parsedProduct.error.issues.some((issue) => issue.path.join('.') === 'id')
    ? 'invalid_product_id'
    : 'missing_product_data';
}

export const useCartStore = create<ICartStore>()(
  persist(
    (set, get) => ({
      invalidItems: [],
      items: [],
      migrationNotice: null,
      hasHydrated: false,

      setHasHydrated: (value) => {
        set({ hasHydrated: value });
      },

      addItem: (product, quantity = 1, variant = null) => {
        const normalizedQuantity = normalizeQuantity(quantity);
        let result: ICartActionResult = { message: null, success: true };
        const parsedProduct = validateCartProduct(product);

        if (!parsedProduct.success) {
          return {
            message: getCartIssueMessage(inferProductIssueCode(product)),
            success: false,
          };
        }

        if (parsedProduct.data.productType === 'standard' && !variant) {
          return {
            message: 'Select a product variant before adding this item to your cart.',
            success: false,
          };
        }

        if (parsedProduct.data.productType === 'kuji' && variant) {
          return {
            message: 'Kuji products do not use product variants.',
            success: false,
          };
        }

        set((state) => {
          clearCheckoutError();

          const nextIdentityKey = getCartLineKey({
            productId: parsedProduct.data.id,
            variantId: parsedProduct.data.productType === 'standard' ? variant?.id ?? null : null,
          });
          const existingItemIndex = state.items.findIndex(
            (item) => getCartItemKey(item) === nextIdentityKey,
          );

          const currentQuantity = existingItemIndex > -1 ? state.items[existingItemIndex].quantity : 0;
          const maxAddableQuantity = Math.max(0, getProductCartQuantityLimit(parsedProduct.data) - currentQuantity);

          if (normalizedQuantity > maxAddableQuantity) {
            result = {
              message: getAddErrorMessage(parsedProduct.data, currentQuantity),
              success: false,
            };
            return state;
          }

          if (existingItemIndex > -1) {
            return {
              items: state.items.map((item, index) => index !== existingItemIndex ? item : {
                ...item,
                product: parsedProduct.data,
                variant,
                quantity: currentQuantity + normalizedQuantity,
              }),
            };
          }

          return {
            items: [
              ...state.items,
              {
                id: crypto.randomUUID(),
                product: parsedProduct.data,
                variant,
                quantity: normalizedQuantity,
              },
            ],
          };
        });

        if (result.success) {
          trackAddToCart(parsedProduct.data, normalizedQuantity, variant);
        }

        return result;
      },

      dismissMigrationNotice: () => {
        set({ migrationNotice: null });
      },

      removeItem: (cartItemId) => {
        if (isCartInteractionLocked()) {
          return;
        }

        const removedItem = get().items.find((item) => item.id === cartItemId);

        clearCheckoutError();

        set((state) => ({
          items: state.items.filter((item) => item.id !== cartItemId),
        }));

        if (removedItem && !get().items.some((item) => item.id === cartItemId)) {
          trackRemoveFromCart([removedItem]);
        }
      },

      restoreLines: (removed) => {
        if (isCartInteractionLocked()) {
          return;
        }

        const cartKeys = new Set(get().items.map(getCartItemKey));
        const missingLines = removed.lines.filter((line) => !cartKeys.has(getCartItemKey(line.item)));

        clearCheckoutError();

        set((state) => {
          const items = [...state.items];
          for (const line of missingLines) {
            items.splice(Math.min(line.index, items.length), 0, line.item);
          }

          const invalidIds = new Set(state.invalidItems.map((item) => item.id));
          return {
            items,
            invalidItems: [
              ...state.invalidItems,
              ...removed.invalidItems.filter((item) => !invalidIds.has(item.id)),
            ],
          };
        });

        for (const { item } of missingLines) {
          trackAddToCart(item.product, item.quantity, item.variant);
        }
      },

      removeInvalidItem: (cartItemId) => {
        if (isCartInteractionLocked()) {
          return;
        }

        clearCheckoutError();

        set((state) => ({
          invalidItems: state.invalidItems.filter((item) => item.id !== cartItemId),
        }));
      },

      removePurchasedLines: (lines) => {
        if (isCartInteractionLocked() || lines.length === 0) {
          return;
        }

        const purchasedQuantities = new Map(lines.map((line) => [getCartLineKey(line), line.quantity]));
        clearCheckoutError();
        set((state) => ({
          items: state.items.flatMap((item) => {
            const purchasedQuantity = purchasedQuantities.get(getCartItemKey(item)) ?? 0;
            if (purchasedQuantity === 0) return [item];
            return item.quantity > purchasedQuantity ? [{ ...item, quantity: item.quantity - purchasedQuantity }] : [];
          }),
        }));
      },

      updateQuantity: (cartItemId, quantity) => {
        if (isCartInteractionLocked()) {
          return CHECKOUT_LOCKED_ACTION_RESULT;
        }

        const previousItem = get().items.find((item) => item.id === cartItemId);
        const normalizedQuantity = normalizeQuantity(quantity);
        let result: ICartActionResult = { message: null, success: true };

        clearCheckoutError();

        set((state) => ({
          items: state.items.map((item) => {
            if (item.id !== cartItemId) {
              return item;
            }

            const sellableQuantity = getCartLineMaxQuantity(item.product);

            if (normalizedQuantity > sellableQuantity && normalizedQuantity > item.quantity) {
              result = {
                message: getUpdateErrorMessage(item.product, item.quantity),
                success: false,
              };
              return item;
            }

            return { ...item, quantity: normalizedQuantity };
          }),
        }));

        const updatedItem = get().items.find((item) => item.id === cartItemId);

        if (result.success && previousItem && updatedItem) {
          const quantityDelta = updatedItem.quantity - previousItem.quantity;

          if (quantityDelta > 0) {
            trackAddToCart(updatedItem.product, quantityDelta, updatedItem.variant);
          } else if (quantityDelta < 0) {
            trackRemoveFromCart([{ ...previousItem, quantity: Math.abs(quantityDelta) }]);
          }
        }

        return result;
      },

      clearCart: () => {
        if (isCartInteractionLocked()) {
          return;
        }

        const removedItems = get().items;

        clearCheckoutError();

        set({ items: [], invalidItems: [], migrationNotice: null });

        if (removedItems.length > 0) {
          trackRemoveFromCart(removedItems);
        }
      },

      getCartSummary: () => {
        return buildCartSummary(get().items);
      },
    }),
    {
      name: CART_STORAGE_KEY,
      storage: cartStorage,
      partialize: (state) => ({
        items: state.items,
        invalidItems: state.invalidItems,
        migrationNotice: state.migrationNotice,
      }),
      migrate: (persistedState, version) => normalizeCartPersistedState(persistedState, version),
      version: CART_STORAGE_VERSION,
      onRehydrateStorage: () => (state) => {
        // Setting it again would save this tab's copy over the one it just loaded.
        if (state && !state.hasHydrated) state.setHasHydrated(true);
      },
    },
  ),
);

syncStoreAcrossTabs(useCartStore, isCartInteractionLocked);
// Another tab's changes were skipped during checkout. Catch up if the shopper is still here when it ends.
useCheckoutUiStore.subscribe((state, previous) => {
  if (previous.isCheckingOut && !state.isCheckingOut) void useCartStore.persist.rehydrate();
});
