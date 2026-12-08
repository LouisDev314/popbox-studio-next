import type { PersistStorage, StorageValue } from 'zustand/middleware';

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
