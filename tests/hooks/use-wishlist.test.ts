import { describe, expect, it, vi } from 'vitest';
import { WISHLIST_STORAGE_KEY } from '@/utils/wishlist';
import {
  createWishlistItem,
  VALID_PRODUCT_ID,
} from '../fixtures';

async function importFreshWishlistStore() {
  vi.resetModules();
  const wishlistStoreModule = await import('@/hooks/use-wishlist');
  return wishlistStoreModule.useWishlistStore;
}

function getPersistedWishlistItems(): unknown[] {
  const storedValue = window.localStorage.getItem(WISHLIST_STORAGE_KEY);
  expect(storedValue).not.toBeNull();

  const parsedValue = JSON.parse(storedValue!) as {
    state: {
      items: unknown[];
    };
  };

  return parsedValue.state.items;
}

describe('useWishlistStore', () => {
  it('hydrates and updates in memory when browser storage is unavailable', async () => {
    const denied = () => { throw new DOMException('Storage unavailable', 'SecurityError'); };
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
    try {
      const store = await importFreshWishlistStore();

      expect(store.getState().hasHydrated).toBe(true);
      expect(read).toHaveBeenCalledWith(WISHLIST_STORAGE_KEY);
      expect(() => store.getState().addWishlistItem(createWishlistItem())).not.toThrow();
      expect(store.getState().items).toEqual([createWishlistItem()]);
    } finally {
      read.mockRestore();
      write.mockRestore();
    }
  });

  it('does not create duplicate wishlist entries', async () => {
    const useWishlistStore = await importFreshWishlistStore();
    const item = createWishlistItem();

    useWishlistStore.getState().addWishlistItem(item);
    useWishlistStore.getState().addWishlistItem(item);

    expect(useWishlistStore.getState().items).toHaveLength(1);
    expect(getPersistedWishlistItems()).toHaveLength(1);
  });

  it('removes a wishlist item from state and persisted storage', async () => {
    const useWishlistStore = await importFreshWishlistStore();

    useWishlistStore.getState().addWishlistItem(createWishlistItem());
    useWishlistStore.getState().removeWishlistItem(VALID_PRODUCT_ID);

    expect(useWishlistStore.getState().items).toHaveLength(0);
    expect(getPersistedWishlistItems()).toHaveLength(0);
  });

  it('adds to what another tab saved instead of overwriting it', async () => {
    const useWishlistStore = await importFreshWishlistStore();
    window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify({ state: { items: [createWishlistItem()] }, version: 0 }));
    window.dispatchEvent(new StorageEvent('storage', { key: WISHLIST_STORAGE_KEY }));

    useWishlistStore.getState().addWishlistItem(createWishlistItem({ id: '22222222-2222-4222-8222-222222222222' }));

    expect(getPersistedWishlistItems()).toHaveLength(2);
  });

  it('keeps the rest of the wishlist when one saved entry is invalid', async () => {
    window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify({
      state: { items: [{ id: 'no-other-fields' }, createWishlistItem()] }, version: 0,
    }));

    const useWishlistStore = await importFreshWishlistStore();
    expect(useWishlistStore.getState().items).toEqual([createWishlistItem()]);
  });

  it('treats removing a missing wishlist item as a safe no-op', async () => {
    const useWishlistStore = await importFreshWishlistStore();

    useWishlistStore.getState().addWishlistItem(createWishlistItem());
    useWishlistStore.getState().removeWishlistItem('missing-product-id');

    expect(useWishlistStore.getState().items).toEqual([createWishlistItem()]);
    expect(getPersistedWishlistItems()).toHaveLength(1);
  });
});
