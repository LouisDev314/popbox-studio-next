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
// Search engines, product feeds and share previews use these links to the full-size photo.
const publicLinkPrefix = '/media/product-images/';
// The types app/media/product-images serves.
const publicLinkType = /^image\/(?:avif|jpeg|png|webp)$/i;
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

function getOriginalHeaders(origin) {
  return ['Content-Type', 'ETag', 'Last-Modified'].flatMap((name) => {
    const value = origin.headers.get(name);
    return value ? [[name, value]] : [];
  });
}

async function loadOriginal(source, storage, fetchOrigin) {
  const { pathname } = new URL(source);
  const key = `${originalPrefix}${pathname}`;
  const stored = readStored(storage, key);
  // Copies saved before headers were kept are downloaded once more.
  if (stored?.headers && Date.now() - stored.storedAt < freshForMs) {
    return new Response(stored.body, { headers: stored.headers });
  }

  try {
    const origin = await fetchOrigin(source, {
      redirect: 'manual',
      signal: AbortSignal.timeout(originTimeoutMs),
    });
    if (origin.ok) {
      const body = await origin.arrayBuffer();
      const headers = getOriginalHeaders(origin);
      if (body.byteLength && cacheableImageType.test(origin.headers.get('Content-Type') ?? '')) {
        updateStorage(() => storage.put(key, { body, headers, storedAt: Date.now() }));
      }
      return new Response(body, { headers });
    }

    if (missingStatuses.has(origin.status)) {
      if (stored) {
        deleteStored(storage, pathname);
      }
      return origin;
    }
    // Keep known images visible while Supabase is restricted, rate limited or down.
    return stored ? new Response(stored.body, { headers: stored.headers }) : origin;
  } catch (error) {
    if (stored) {
      return new Response(stored.body, { headers: stored.headers });
    }
    if (error?.name === 'TimeoutError') {
      return new Response(null, { status: 504 });
    }
    throw error;
  }
}

/** The stored photo behind a public link, or null when the route has to answer, such as for a renamed photo. */
async function getPublicLinkImage(request, env, storage, fetchOrigin) {
  const { pathname } = new URL(request.url);
  if (request.method !== 'GET' || !pathname.startsWith(publicLinkPrefix) || !env.NEXT_PUBLIC_SUPABASE_URL) {
    return null;
  }

  const bucket = env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET?.trim() || 'product-images';
  const source = `${env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, '')}/storage/v1/object/public/${bucket}/${
    pathname.slice(publicLinkPrefix.length)}`;
  if (!isPublicProductImage(source, env)) {
    return null;
  }

  const original = await loadOriginal(source, storage, fetchOrigin).catch(() => null);
  if (!original?.ok || !publicLinkType.test(original.headers.get('Content-Type') ?? '')) {
    return null;
  }

  const body = await original.arrayBuffer();
  if (!body.byteLength) {
    return null;
  }
  const headers = new Headers(original.headers);
  headers.set('Cache-Control', 'public, max-age=3600');
  headers.set('Content-Disposition', 'inline');
  headers.set('Content-Length', String(body.byteLength));
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Robots-Tag', 'all');
  return new Response(body, { headers });
}

/** Serves a product image from the stored copies, and renders only sizes that are not stored yet. */
export async function fetchWithStoredImage(request, env, { kv: storage, sql }, render, fetchOrigin = fetch) {
  const publicLinkImage = await getPublicLinkImage(request, env, storage, fetchOrigin);
  if (publicLinkImage) {
    return publicLinkImage;
  }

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
