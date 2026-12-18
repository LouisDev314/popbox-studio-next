// Product images use upload-specific keys. Keep a shorter browser TTL for assets
// that are replaced in place or removed from the catalog.
const cacheControl = 'public, max-age=3600, s-maxage=86400';
const cacheStatusHeader = 'X-PopBox-Image-Cache';
const cacheableImageType = /^image\/(?:avif|gif|jpeg|png|webp)$/i;
const originRequestHeaders = [
  'Authorization', 'Range', 'If-Match', 'If-None-Match', 'If-Modified-Since', 'If-Unmodified-Since', 'If-Range',
];

function getCacheKey(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== '/_next/image' || request.method !== 'GET'
    || originRequestHeaders.some((header) => request.headers.has(header))) {
    return null;
  }

  const params = url.searchParams;
  const source = params.get('url');
  const width = params.get('w');
  const quality = params.get('q');
  if (params.size !== 3 || [source, width, quality].some((value) => !value)) {
    return null;
  }

  let imageUrl;
  let supabaseOrigin;
  try {
    imageUrl = new URL(source);
    supabaseOrigin = new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin;
  } catch {
    return null;
  }

  const bucket = env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET?.trim() || 'product-images';
  const prefix = `/storage/v1/object/public/${bucket}/products/`;
  const productKey = imageUrl.pathname.slice(prefix.length);
  if (imageUrl.origin !== supabaseOrigin || imageUrl.protocol !== 'https:'
    || imageUrl.username || imageUrl.password || imageUrl.search || imageUrl.hash
    || !imageUrl.pathname.startsWith(prefix) || !/^[a-z0-9-]+(?:\/[a-z0-9_.-]+)+$/i.test(productKey)) {
    return null;
  }

  // Match the WebP negotiation in OpenNext with the single format in next.config.ts.
  const format = request.headers.get('Accept')?.includes('image/webp') ? 'webp' : 'source';
  url.search = new URLSearchParams({ url: source, w: width, q: quality, __popbox_image_v1: format }).toString();
  return new Request(url);
}

export async function fetchWithProductImageCache(request, env, ctx, render, cache = globalThis.caches?.default) {
  const key = cache && env.IMAGES && getCacheKey(request, env);
  if (!key) {
    return render();
  }

  const cached = await cache.match(key).catch(() => undefined);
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
  response.headers.set('Cache-Control', cacheControl);
  response.headers.set(cacheStatusHeader, 'MISS');
  ctx.waitUntil(cache.put(key, response.clone()).catch(() => {}));
  return response;
}
