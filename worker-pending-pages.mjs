// Next keeps one promise per page that is loading, so visitors who open it together share the work.
// That list outlives the renderer: when Cloudflare replaces the Durable Object mid-load, its promises
// can never settle, and the page would fail for everyone until the next deploy.
const cloudflareContext = Symbol.for('__cloudflare-context__');
const noRenderer = {};

/** A Map that starts empty for each renderer, so a new one never waits for a page its predecessor was loading. */
export function createPendingPages() {
  const pagesByRenderer = new WeakMap();

  function getPages() {
    // OpenNext keeps the Durable Object's own context here for the whole request.
    const renderer = globalThis[cloudflareContext]?.ctx ?? noRenderer;
    let pages = pagesByRenderer.get(renderer);
    if (!pages) {
      pages = new Map();
      pagesByRenderer.set(renderer, pages);
    }
    return pages;
  }

  return {
    get: (key) => getPages().get(key),
    set: (key, value) => getPages().set(key, value),
    delete: (key) => getPages().delete(key),
  };
}

// scripts/patch-worker-build.mjs makes the built Next server call this.
globalThis.__popboxCreatePendingPages = createPendingPages;
