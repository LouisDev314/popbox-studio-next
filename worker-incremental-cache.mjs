// OpenNext keeps its build seeds in Workers KV. The renderer owns live entries
// so routine ISR and invalidation use the SQLite Durable Object write allowance.
export function createRendererIncrementalCache(storage, seed) {
  return {
    async get(key, type) {
      let entry = storage.get(key);
      if (entry === undefined) {
        const seeded = await seed.get(key, type);
        // Another request can revalidate or invalidate this key during the KV read.
        entry = storage.get(key);
        if (entry === undefined) {
          return seeded;
        }
      }

      return entry === null || type !== 'json' ? entry : JSON.parse(entry);
    },

    async put(key, value) {
      storage.put(key, value);
    },

    async delete(key) {
      // Keep the original build seed from reappearing before regeneration.
      storage.put(key, null);
    },
  };
}
