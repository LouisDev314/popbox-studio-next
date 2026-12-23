import { nextImageVariants } from './configs/next-image-variants.mjs';

// Product images use upload-specific keys. Keep a shorter browser TTL for assets
// that are replaced in place or removed from the catalog.
const variantCacheControl = 'public, max-age=3600, s-maxage=86400';
const fallbackCacheControl = 'public, max-age=300, s-maxage=86400';
export const imageFallbackHeader = 'X-PopBox-Image-Fallback';
const cacheStatusHeader = 'X-PopBox-Image-Cache';
export const cacheableImageType = /^image\/(?:avif|gif|jpeg|png|webp)$/i;
const allowedWidths = new Set([...nextImageVariants.deviceSizes, ...nextImageVariants.imageSizes].map(String));
const allowedQualities = new Set(nextImageVariants.qualities.map(String));
const originRequestHeaders = [
  'Authorization', 'Range', 'If-Match', 'If-None-Match', 'If-Modified-Since', 'If-Unmodified-Since', 'If-Range',
];

export function isPublicProductImage(source, env) {
  let imageUrl;
  let supabaseOrigin;
  try {
    imageUrl = new URL(source);
    supabaseOrigin = new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin;
  } catch {
    return false;
  }

  const bucket = env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET?.trim() || 'product-images';
  const prefix = `/storage/v1/object/public/${bucket}/products/`;
  const productKey = imageUrl.pathname.slice(prefix.length);
  return imageUrl.origin === supabaseOrigin && imageUrl.protocol === 'https:'
    && !imageUrl.username && !imageUrl.password && !imageUrl.search && !imageUrl.hash
    && imageUrl.pathname.startsWith(prefix) && /^[a-z0-9-]+(?:\/[a-z0-9_.-]+)+$/i.test(productKey);
}

function getCacheKeys(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== '/_next/image' || request.method !== 'GET'
    || originRequestHeaders.some((header) => request.headers.has(header))) {
    return null;
  }

  const params = url.searchParams;
  const source = params.get('url');
  const width = params.get('w');
  const quality = params.get('q');
  if (params.size !== 3 || !source || !allowedWidths.has(width) || !allowedQualities.has(quality)
    || !isPublicProductImage(source, env)) {
    return null;
  }

  // OpenNext chooses the first configured format the request accepts.
  const accept = request.headers.get('Accept') ?? '';
  const mediaType = nextImageVariants.formats.find((value) => accept.includes(value));
  const format = mediaType?.replace('image/', '') ?? 'source';
  url.search = new URLSearchParams({ url: source, w: width, q: quality, __popbox_image_v1: format }).toString();
  const variant = new Request(url);

  // Quota fallbacks return the same original for every width and format.
  url.search = new URLSearchParams({ url: source, __popbox_image_v1: 'quota-fallback' }).toString();
  return { variant, fallback: new Request(url) };
}

export async function fetchWithProductImageCache(request, env, ctx, render, cache = globalThis.caches?.default) {
  const keys = cache && env.IMAGES && getCacheKeys(request, env);
  if (!keys) {
    return render();
  }

  const variant = await cache.match(keys.variant).catch(() => undefined);
  const cached = variant ?? await cache.match(keys.fallback).catch(() => undefined);
  if (cached) {
    const response = new Response(cached.body, cached);
    response.headers.set(cacheStatusHeader, 'HIT');
    return response;
  }

  const upstream = await render();
  if (upstream.status !== 200 || !upstream.body || upstream.headers.has('Set-Cookie')
    || !cacheableImageType.test(upstream.headers.get('Content-Type') ?? '')
    || /(?:^|,)\s*(?:private|no-store|no-cache)\b/i.test(upstream.headers.get('Cache-Control') ?? '')) {
    return upstream;
  }

  const response = new Response(upstream.body, upstream);
  const isQuotaFallback = upstream.headers.get(imageFallbackHeader) === 'quota';
  response.headers.set('Cache-Control', isQuotaFallback ? fallbackCacheControl : variantCacheControl);
  response.headers.set(cacheStatusHeader, 'MISS');
  const key = isQuotaFallback ? keys.fallback : keys.variant;
  ctx.waitUntil(cache.put(key, response.clone()).catch(() => {}));
  return response;
}
