// Each release saves its pages under its own build ID and never reads those of earlier builds.
// Earlier ones stay for an hour, so a release that is still rolling out keeps its pages.
const keepOldBuildsForMs = 60 * 60 * 1000;
const oldEntriesPerWrite = 10;

/** Removes a few entries of other builds. Keys are `<prefix>/<buildId>/<hash>.<type>`. */
function removeOldBuildEntries(storage, key) {
  const build = key.slice(0, key.lastIndexOf('/'));
  const prefix = build.slice(0, build.lastIndexOf('/') + 1);
  if (!prefix) {
    return 0;
  }

  // Read only the keys before and after this build's own. "0" is the character after "/".
  const before = storage.list({ prefix, end: `${build}/`, limit: oldEntriesPerWrite });
  const oldKeys = Array.from(before, ([oldKey]) => oldKey);
  if (oldKeys.length < oldEntriesPerWrite) {
    const after = storage.list({ prefix, start: `${build}0`, limit: oldEntriesPerWrite - oldKeys.length });
    oldKeys.push(...Array.from(after, ([oldKey]) => oldKey));
  }
  oldKeys.forEach((oldKey) => storage.delete(oldKey));
  return oldKeys.length;
}

// OpenNext keeps its build seeds in Workers KV. The renderer owns live entries
// so routine ISR and invalidation use the SQLite Durable Object write allowance.
export function createRendererIncrementalCache(storage, seed) {
  let hasOldBuilds = true;

  function cleanUp(key) {
    // OpenNext sets the build time when it starts.
    if (!hasOldBuilds || Date.now() - (globalThis.__BUILD_TIMESTAMP_MS__ ?? 0) < keepOldBuildsForMs) {
      return;
    }
    try {
      hasOldBuilds = removeOldBuildEntries(storage, key) === oldEntriesPerWrite;
    } catch {
      // A failed cleanup must not stop the page from being saved. The next write tries again.
    }
  }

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
      // Clean up first: a full store refuses new pages but still allows deletes.
      cleanUp(key);
      storage.put(key, value);
    },

    async delete(key) {
      // Keep the original build seed from reappearing before regeneration.
      storage.put(key, null);
    },
  };
}
