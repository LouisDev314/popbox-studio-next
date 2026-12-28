import { cacheableImageType, getImageFormat, imageFallbackHeader, isPublicProductImage } from './worker-image-cache.mjs';

// Each size, format and edge location needs the same original. The single renderer keeps
// one copy in its own SQLite storage, so Supabase egress follows the catalog, not traffic.
const originalPrefix = 'product-image-original/v1';
// Images Free counts every photo and width again each month. Keeping the resized copies too
// means a photo is resized once, until the photo itself changes.
const resizedPrefix = 'product-image-resized/v1';
// The renderer's storage holds 1 GB and saved pages need it too, so resized copies stop well before that.
const maxStorageBytesForResized = 700 * 1024 * 1024;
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

function deleteStored(storage, pathname) {
  updateStorage(() => {
    storage.delete(`${originalPrefix}${pathname}`);
    for (const [key] of storage.list({ prefix: `${resizedPrefix}${pathname}?` })) {
      storage.delete(key);
    }
  });
}

async function getDigest(body) {
  const hash = await crypto.subtle.digest('SHA-256', body);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// OpenNext reads local image paths through env.ASSETS. Presenting an allowed product image
// as a local path supplies the stored original and keeps its validation and resizing.
function asLocalImage(request, env, pathname, getOriginal) {
  const url = new URL(request.url);
  url.searchParams.set('url', pathname);
  return [
    new Request(url, { headers: request.headers }),
    { ...env, ASSETS: { fetch: async () => getOriginal() } },
  ];
}

async function loadOriginal(source, storage, fetchOrigin) {
  const { pathname } = new URL(source);
  const key = `${originalPrefix}${pathname}`;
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
        deleteStored(storage, pathname);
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

/** Serves a product image from the stored copies, and renders only sizes that are not stored yet. */
export async function fetchWithStoredImage(request, env, { kv: storage, sql }, render, fetchOrigin = fetch) {
  const url = new URL(request.url);
  const sources = url.searchParams.getAll('url');
  if (request.method !== 'GET' || url.pathname !== '/_next/image'
    || sources.length !== 1 || !isPublicProductImage(sources[0], env)) {
    return render(request, env);
  }

  const [source] = sources;
  const { pathname } = new URL(source);
  const original = await loadOriginal(source, storage, fetchOrigin);
  if (!original.ok) {
    return render(...asLocalImage(request, env, pathname, () => original));
  }

  const body = await original.arrayBuffer();
  const digest = await getDigest(body);
  const variant = new URLSearchParams({
    w: url.searchParams.get('w') ?? '', q: url.searchParams.get('q') ?? '', format: getImageFormat(request),
  });
  const key = `${resizedPrefix}${pathname}?${variant}`;
  const resized = readStored(storage, key);
  // A photo replaced under the same name has a new digest, so its old sizes are not used again.
  if (resized?.digest === digest) {
    return new Response(resized.body, { headers: resized.headers });
  }

  const response = await render(...asLocalImage(request, env, pathname, () => new Response(body)));
  if (response.status !== 200 || response.headers.has(imageFallbackHeader)
    || !cacheableImageType.test(response.headers.get('Content-Type') ?? '')) {
    return response;
  }

  const resizedBody = await response.arrayBuffer();
  if (resizedBody.byteLength && sql.databaseSize < maxStorageBytesForResized) {
    updateStorage(() => storage.put(key, { body: resizedBody, digest, headers: [...response.headers] }));
  }
  return new Response(resizedBody, response);
}
