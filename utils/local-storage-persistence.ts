import type { PersistStorage, StorageValue } from 'zustand/middleware';

interface IPersistedStore {
  persist: {
    getOptions: () => { name?: string };
    rehydrate: () => Promise<void> | void;
  };
}

/**
 * Loads what another tab saved, so the next change here adds to it instead of overwriting it.
 * A page restored by the Back button missed those changes, so it loads them too.
 */
export function syncStoreAcrossTabs(store: IPersistedStore, isPaused = () => false): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.addEventListener('storage', (event) => {
    if (event.key === store.persist.getOptions().name && !isPaused()) {
      void store.persist.rehydrate();
    }
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      void store.persist.rehydrate();
    }
  });
}

export function createLocalStoragePersistence<State>(
  parse: (value: string) => StorageValue<State> | null,
): PersistStorage<State> {
  const removeItem = (name: string) => {
    if (typeof window === 'undefined') {
      return;
    }

    try {
      window.localStorage.removeItem(name);
    } catch {
      // Storage can be disabled by browser policy.
    }
  };

  return {
    getItem: (name) => {
      if (typeof window === 'undefined') {
        return null;
      }

      let storedValue: string | null;
      try {
        storedValue = window.localStorage.getItem(name);
      } catch {
        return null;
      }

      if (!storedValue) {
        return null;
      }

      try {
        return parse(storedValue);
      } catch {
        removeItem(name);
        return null;
      }
    },
    setItem: (name, value) => {
      if (typeof window === 'undefined') {
        return;
      }

      try {
        window.localStorage.setItem(name, JSON.stringify(value));
      } catch {
        // Keep the in-memory store usable when persistence fails.
      }
    },
    removeItem,
  };
}
