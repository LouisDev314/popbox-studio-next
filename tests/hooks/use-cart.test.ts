import { describe, expect, it, vi } from 'vitest';
import {
  CART_STORAGE_KEY,
  CART_STORAGE_VERSION,
  parseCartStorageValue,
} from '@/utils/cart-storage';
import {
  createCartItem,
  createCartProduct,
  VALID_PRODUCT_ID,
  VALID_VARIANT_ID,
} from '../fixtures';

const OTHER_PRODUCT_ID = '22222222-2222-4222-8222-222222222222';
const DEFAULT_VARIANT = {
  id: VALID_VARIANT_ID,
  name: 'Default',
  priceCents: 4999,
};

async function importFreshCartStore() {
  vi.resetModules();
  const cartStoreModule = await import('@/hooks/use-cart');
  return cartStoreModule.useCartStore;
}

describe('useCartStore', () => {
  it('hydrates and updates in memory when browser storage is unavailable', async () => {
    const denied = () => { throw new DOMException('Storage unavailable', 'SecurityError'); };
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
    try {
      const store = await importFreshCartStore();

      expect(store.getState().hasHydrated).toBe(true);
      expect(read).toHaveBeenCalledWith(CART_STORAGE_KEY);
      expect(() => store.getState().addItem(createCartProduct(), 1, DEFAULT_VARIANT)).not.toThrow();
      expect(store.getState().items).toHaveLength(1);
    } finally {
      read.mockRestore();
      write.mockRestore();
    }
  });

  it('fires add_to_cart only after the cart confirms a successful add', async () => {
    window.__popboxGaReady = true;
    window.__popboxGaStorefrontActive = true;
    window.gtag = vi.fn();
    const useCartStore = await importFreshCartStore();

    const failedResult = useCartStore.getState().addItem(createCartProduct({ id: 'legacy-figure' }));
    const successfulResult = useCartStore.getState().addItem(createCartProduct(), 2, DEFAULT_VARIANT);

    expect(failedResult.success).toBe(false);
    expect(successfulResult.success).toBe(true);
    expect(window.gtag).toHaveBeenCalledTimes(1);
    expect(window.gtag).toHaveBeenCalledWith('event', 'add_to_cart', expect.objectContaining({
      currency: 'CAD',
      value: 99.98,
      items: [expect.objectContaining({
        item_variant: 'Default',
        quantity: 2,
      })],
    }));

    delete window.__popboxGaReady;
    delete window.__popboxGaStorefrontActive;
    delete window.gtag;
  });

  it('stores the backend UUID when adding an item', async () => {
    const useCartStore = await importFreshCartStore();
    const result = useCartStore.getState().addItem(createCartProduct(), 2, DEFAULT_VARIANT);

    expect(result).toEqual({ message: null, success: true });
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCartStore.getState().items[0]?.product.id).toBe(VALID_PRODUCT_ID);
  });

  it('caps a Kuji line at 20 tickets when more are in stock', async () => {
    const useCartStore = await importFreshCartStore();
    const kuji = createCartProduct({
      productType: 'kuji',
      defaultVariantId: null,
      inventory: { onHand: 80, reserved: 0, available: 80, lowStockThreshold: 5 },
    });

    expect(useCartStore.getState().addItem(kuji, 18).success).toBe(true);
    expect(useCartStore.getState().addItem(kuji, 3)).toEqual({
      message: 'Up to 20 tickets per order.',
      success: false,
    });
    expect(useCartStore.getState().addItem(kuji, 2).success).toBe(true);

    const lineId = useCartStore.getState().items[0]!.id;
    expect(useCartStore.getState().updateQuantity(lineId, 21)).toEqual({
      message: 'Up to 20 tickets per order.',
      success: false,
    });
    expect(useCartStore.getState().items[0]?.quantity).toBe(20);
  });

  it('rejects adding a product with an invalid product id', async () => {
    const useCartStore = await importFreshCartStore();
    const result = useCartStore.getState().addItem(
      createCartProduct({ id: 'legacy-figure' }),
    );

    expect(result.success).toBe(false);
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  describe('with the cart open in another tab', () => {
    const saveInOtherTab = (items: unknown[]) => {
      const value = JSON.stringify({ state: { items, invalidItems: [], migrationNotice: null }, version: CART_STORAGE_VERSION });
      window.localStorage.setItem(CART_STORAGE_KEY, value);
      return value;
    };
    const notify = () => window.dispatchEvent(new StorageEvent('storage', { key: CART_STORAGE_KEY }));

    it('adds to what the other tab saved instead of overwriting it', async () => {
      const useCartStore = await importFreshCartStore();
      saveInOtherTab([createCartItem({ quantity: 2 })]);
      const write = vi.spyOn(Storage.prototype, 'setItem');
      notify();

      expect(useCartStore.getState().items).toMatchObject([{ quantity: 2 }]);
      // Writing here could undo a change the other tab makes at the same moment.
      expect(write).not.toHaveBeenCalled();

      useCartStore.getState().addItem(createCartProduct({ id: OTHER_PRODUCT_ID }), 1, DEFAULT_VARIANT);
      expect(useCartStore.getState().items).toHaveLength(2);
    });

    it('keeps the cart as it is during checkout, then catches up when the page is restored', async () => {
      const useCartStore = await importFreshCartStore();
      const { useCheckoutUiStore } = await import('@/hooks/use-checkout-ui');
      useCartStore.getState().addItem(createCartProduct(), 1, DEFAULT_VARIANT);
      useCheckoutUiStore.getState().beginCheckout();
      saveInOtherTab([]);

      notify();
      expect(useCartStore.getState().items).toHaveLength(1);

      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
      expect(useCartStore.getState().items).toHaveLength(0);
    });

    it('catches up when checkout ends without leaving the page', async () => {
      const useCartStore = await importFreshCartStore();
      const { useCheckoutUiStore } = await import('@/hooks/use-checkout-ui');
      useCheckoutUiStore.getState().beginCheckout();
      saveInOtherTab([createCartItem({ quantity: 2 })]);
      notify();
      expect(useCartStore.getState().items).toHaveLength(0);

      useCheckoutUiStore.getState().setCheckoutError('Not enough stock left.');
      expect(useCartStore.getState().items).toMatchObject([{ quantity: 2 }]);
    });
  });

  it('classifies malformed persisted cart items as invalid items', () => {
    const parsedValue = parseCartStorageValue(JSON.stringify({
      state: {
        items: [
          createCartItem({
            product: createCartProduct({ id: 'legacy-figure' }),
          }),
        ],
      },
      version: 0,
    }));

    expect(parsedValue?.state.items).toHaveLength(0);
    expect(parsedValue?.state.invalidItems).toHaveLength(1);
    expect(parsedValue?.state.invalidItems[0]?.issueCode).toBe('invalid_product_id');
  });

  it('rehydrates legacy persisted items into invalidItems without crashing', async () => {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      state: {
        items: [
          createCartItem({
            product: createCartProduct({ id: 'legacy-figure' }),
          }),
        ],
      },
      version: 0,
    }));

    const useCartStore = await importFreshCartStore();

    expect(useCartStore.getState().items).toHaveLength(0);
    expect(useCartStore.getState().invalidItems).toHaveLength(1);
    expect(useCartStore.getState().invalidItems[0]?.issueCode).toBe('invalid_product_id');

    const migratedInvalidItemId = useCartStore.getState().invalidItems[0]?.id;
    expect(migratedInvalidItemId).toBe('cart-item-1');

    useCartStore.getState().removeInvalidItem(migratedInvalidItemId!);
    expect(useCartStore.getState().invalidItems).toHaveLength(0);
  });

  it('writes persisted cart data using the current schema version', async () => {
    const useCartStore = await importFreshCartStore();

    const result = useCartStore.getState().addItem(createCartProduct(), 2, DEFAULT_VARIANT);
    const storedValue = window.localStorage.getItem(CART_STORAGE_KEY);

    expect(result).toEqual({ message: null, success: true });
    expect(storedValue).not.toBeNull();
    expect(JSON.parse(storedValue!)).toMatchObject({
      version: CART_STORAGE_VERSION,
      state: {
        invalidItems: [],
        items: [
          {
            product: {
              id: VALID_PRODUCT_ID,
            },
            quantity: 2,
          },
        ],
      },
    });
  });

  it('removes purchased line identities from cart state and persisted storage', async () => {
    const useCartStore = await importFreshCartStore();

    useCartStore.getState().addItem(createCartProduct(), 3, DEFAULT_VARIANT);
    useCartStore.getState().addItem(createCartProduct({
      id: OTHER_PRODUCT_ID,
      name: 'Unrelated Figure',
      slug: 'unrelated-figure',
    }), 1, {
      ...DEFAULT_VARIANT,
      id: '44444444-4444-4444-8444-444444444444',
    });
    useCartStore.getState().removePurchasedLines([{
      productId: VALID_PRODUCT_ID,
      variantId: VALID_VARIANT_ID,
      quantity: 3,
    }]);

    expect(useCartStore.getState().items).toEqual([
      expect.objectContaining({
        product: expect.objectContaining({ id: OTHER_PRODUCT_ID }),
        quantity: 1,
      }),
    ]);
    expect(JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY)!)).toMatchObject({
      state: {
        items: [
          {
            product: {
              id: OTHER_PRODUCT_ID,
            },
            quantity: 1,
          },
        ],
      },
    });
  });

  it('degrades malformed legacy persisted entries safely', async () => {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({
      state: {
        items: [
          null,
          {
            id: 'cart-item-2',
            product: {
              name: 'Broken figure',
            },
            quantity: 'two',
          },
        ],
        invalidItems: ['bad-persisted-item'],
      },
      version: 1,
    }));

    const useCartStore = await importFreshCartStore();

    expect(useCartStore.getState().items).toHaveLength(0);
    expect(useCartStore.getState().invalidItems).toHaveLength(3);
  });
});
