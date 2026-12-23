import { cacheableImageType, isPublicProductImage } from './worker-image-cache.mjs';

// Each size, format and edge location needs the same original. The single renderer keeps
// one copy in its own SQLite storage, so Supabase egress follows the catalog, not traffic.
const keyPrefix = 'product-image-original/v1';
const freshForMs = 7 * 24 * 60 * 60 * 1000;
const originTimeoutMs = 7000;
// Supabase Storage answers 400 for a missing public object.
const missingStatuses = new Set([400, 404, 410]);

function readStored(storage, key) {
  try {
    return storage.get(key);
  } catch {
    return undefined;
  }
}

function updateStorage(update) {
  try {
    update();
  } catch {
    // A full or unavailable store must not stop the image from being served.
  }
}

async function loadOriginal(source, storage, fetchOrigin) {
  const key = `${keyPrefix}${new URL(source).pathname}`;
  const stored = readStored(storage, key);
  if (stored && Date.now() - stored.storedAt < freshForMs) {
    return new Response(stored.body);
  }

  try {
    const origin = await fetchOrigin(source, {
      redirect: 'manual',
      signal: AbortSignal.timeout(originTimeoutMs),
    });
    if (origin.ok) {
      const body = await origin.arrayBuffer();
      if (body.byteLength && cacheableImageType.test(origin.headers.get('Content-Type') ?? '')) {
        updateStorage(() => storage.put(key, { body, storedAt: Date.now() }));
      }
      return new Response(body);
    }

    if (missingStatuses.has(origin.status)) {
      if (stored) {
        updateStorage(() => storage.delete(key));
      }
      return origin;
    }
    // Keep known images visible while Supabase is restricted, rate limited or down.
    return stored ? new Response(stored.body) : origin;
  } catch (error) {
    if (stored) {
      return new Response(stored.body);
    }
    if (error?.name === 'TimeoutError') {
      return new Response(null, { status: 504 });
    }
    throw error;
  }
}

// OpenNext reads local image paths through env.ASSETS. Presenting an allowed product image
// as a local path supplies the stored original and keeps its validation and resizing.
export function withStoredOriginal(request, env, storage, fetchOrigin = fetch) {
  const url = new URL(request.url);
  const sources = url.searchParams.getAll('url');
  if (request.method !== 'GET' || url.pathname !== '/_next/image'
    || sources.length !== 1 || !isPublicProductImage(sources[0], env)) {
    return { request, env };
  }

  const [source] = sources;
  url.searchParams.set('url', new URL(source).pathname);
  return {
    request: new Request(url, { headers: request.headers }),
    env: { ...env, ASSETS: { fetch: () => loadOriginal(source, storage, fetchOrigin) } },
  };
}
