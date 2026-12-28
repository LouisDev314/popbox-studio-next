import { describe, expect, it, vi } from 'vitest';
import { fetchWithProductImageCache } from '../../worker-image-cache.mjs';
import { fetchWithImageFallback } from '../../worker-preview-policy.mjs';

const env = { IMAGES: {}, NEXT_PUBLIC_SUPABASE_URL: 'https://storage.example.com' };
const image = 'https://storage.example.com/storage/v1/object/public/product-images/products/product-id/front.jpg';
const cacheHeader = 'X-PopBox-Image-Cache';

function imageRequest({ source = image, width = '640', accept = 'image/webp', headers = {} } = {}) {
  const url = new URL('https://www.popboxstudio.com/_next/image');
  url.search = new URLSearchParams({ url: source, w: width, q: '75' }).toString();
  return new Request(url, { headers: { Accept: accept, ...headers } });
}

function fixture() {
  const stored = new Map<string, Response>();
  const pending: Promise<unknown>[] = [];
  const cache = {
    match: vi.fn(async (key: Request) => stored.get(key.url)?.clone()),
    put: vi.fn(async (key: Request, response: Response) => { stored.set(key.url, response); }),
  };
  return { cache, ctx: { waitUntil: (work: Promise<unknown>) => { pending.push(work); } }, pending };
}

function resizedImage() {
  return new Response('resized bytes', { headers: { 'Content-Type': 'image/webp', Vary: 'Accept' } });
}

describe('Cloudflare product image cache', () => {
  it('serves a repeat request from the edge with no renderer or origin fetch', async () => {
    const { cache, ctx, pending } = fixture();
    const render = vi.fn(async () => resizedImage());

    const first = await fetchWithProductImageCache(imageRequest(), env, ctx, render, cache);
    await Promise.all(pending);
    const repeat = await fetchWithProductImageCache(
      imageRequest({ accept: 'image/avif,image/webp,*/*' }), env, ctx, render, cache,
    );

    expect(first.headers.get(cacheHeader)).toBe('MISS');
    expect(repeat.headers.get(cacheHeader)).toBe('HIT');
    expect(repeat.headers.get('Cache-Control')).toBe('public, max-age=3600, s-maxage=86400');
    expect(repeat.headers.get('Vary')).toBe('Accept');
    expect(await first.text()).toBe('resized bytes');
    expect(await repeat.text()).toBe('resized bytes');
    expect(render).toHaveBeenCalledTimes(1);
    expect(cache.put).toHaveBeenCalledTimes(1);
  });

  it('keeps responsive sizes and negotiated formats separate', async () => {
    const { cache, ctx } = fixture();
    const render = vi.fn(async () => resizedImage());

    for (const request of [imageRequest(), imageRequest({ width: '828' }), imageRequest({ accept: 'image/jpeg' })]) {
      const response = await fetchWithProductImageCache(request, env, ctx, render, cache);
      expect(response.headers.get(cacheHeader)).toBe('MISS');
    }

    expect(render).toHaveBeenCalledTimes(3);
    expect(new Set(cache.put.mock.calls.map(([key]) => key.url)).size).toBe(3);
  });

  it.each([
    imageRequest({ source: image.replace('storage.example.com', 'unrelated.example.com') }),
    imageRequest({ source: image.replace('/object/public/', '/object/sign/') + '?token=fixture' }),
    imageRequest({ source: image.replace('/products/', '/admin/') }),
    imageRequest({ source: image + '?download=' }),
    imageRequest({ headers: { Range: 'bytes=0-100' } }),
    imageRequest({ width: '999' }),
  ])('leaves requests outside the public product variant scope to the renderer', async (request) => {
    const { cache, ctx } = fixture();
    const render = vi.fn(async () => resizedImage());

    const response = await fetchWithProductImageCache(request, env, ctx, render, cache);

    expect(response.headers.get(cacheHeader)).toBeNull();
    expect(cache.match).not.toHaveBeenCalled();
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('keeps a quota fallback to its own width, so other widths can still be resized', async () => {
    const { cache, ctx, pending } = fixture();
    await fetchWithProductImageCache(imageRequest(), env, ctx, resizedImage, cache);
    await Promise.all(pending);

    const request = imageRequest({ width: '1920' });
    const quotaError = Object.assign(new Error('Images transformation quota'), { code: 9422 });
    const worker = {
      fetch: vi.fn().mockRejectedValueOnce(quotaError).mockResolvedValueOnce(
        new Response('original bytes', { headers: { 'Content-Type': 'image/jpeg' } }),
      ),
    };
    const render = () => fetchWithImageFallback(worker, request, env, ctx);

    const response = await fetchWithProductImageCache(request, env, ctx, render, cache);

    expect(await response.text()).toBe('original bytes');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300, s-maxage=86400');
    expect(response.headers.get(cacheHeader)).toBe('MISS');
    await Promise.all(pending);

    const repeat = await fetchWithProductImageCache(request, env, ctx, render, cache);
    expect(repeat.headers.get(cacheHeader)).toBe('HIT');
    expect(repeat.headers.get('X-PopBox-Image-Fallback')).toBe('quota');
    expect(await repeat.text()).toBe('original bytes');
    expect(worker.fetch).toHaveBeenCalledTimes(2);

    const otherWidth = await fetchWithProductImageCache(
      imageRequest({ width: '828' }), env, ctx, async () => resizedImage(), cache,
    );
    expect(otherWidth.headers.get('X-PopBox-Image-Fallback')).toBeNull();
    expect(await otherWidth.text()).toBe('resized bytes');

    const cachedVariant = await fetchWithProductImageCache(imageRequest(), env, ctx, render, cache);
    expect(cachedVariant.headers.get(cacheHeader)).toBe('HIT');
    expect(cachedVariant.headers.get('X-PopBox-Image-Fallback')).toBeNull();
    expect(await cachedVariant.text()).toBe('resized bytes');
  });

  it('serves the resized image when cache operations fail', async () => {
    const { cache, ctx, pending } = fixture();
    cache.match.mockRejectedValueOnce(new Error('cache unavailable'));
    cache.put.mockRejectedValueOnce(new Error('cache unavailable'));

    const response = await fetchWithProductImageCache(imageRequest(), env, ctx, resizedImage, cache);

    expect(await response.text()).toBe('resized bytes');
    await expect(Promise.all(pending)).resolves.toHaveLength(1);
  });
});
