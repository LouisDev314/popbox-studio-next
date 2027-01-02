import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchWithStoredImage } from '../../worker-image-originals.mjs';

type StoredImage = { body: ArrayBuffer };
type RenderEnv = { ASSETS: { fetch: (url: string) => Promise<Response> } };

const env = { ASSETS: { fetch: vi.fn() }, IMAGES: {}, NEXT_PUBLIC_SUPABASE_URL: 'https://storage.example.com' };
const path = '/storage/v1/object/public/product-images/products/product-id/front.jpg';
const image = `https://storage.example.com${path}`;
const day = 24 * 60 * 60 * 1000;

function imageRequest(width = '640', source = image, init?: RequestInit) {
  const url = new URL('https://www.popboxstudio.com/_next/image');
  url.search = new URLSearchParams({ url: source, w: width, q: '75' }).toString();
  return new Request(url, { headers: { Accept: 'image/webp' }, ...init });
}

function original(bytes = 'original bytes') {
  return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg' } });
}

function fixture() {
  const entries = new Map<string, StoredImage>();
  const storage = {
    get: vi.fn((key: string) => entries.get(key)),
    put: vi.fn((key: string, value: StoredImage) => { entries.set(key, value); }),
    delete: vi.fn((key: string) => entries.delete(key)),
    list: vi.fn(({ prefix }: { prefix: string }) => [...entries].filter(([key]) => key.startsWith(prefix))),
  };
  const sql = { databaseSize: 0 };
  const fetchOrigin = vi.fn(async () => original());
  // Stands in for OpenNext: reads the original through ASSETS and "resizes" it.
  const render = vi.fn(async (request: Request, renderEnv: RenderEnv) => {
    const source = await renderEnv.ASSETS.fetch(request.url);
    const bytes = await source.text();
    if (!source.ok || bytes.startsWith('<')) {
      return new Response(null, { status: source.ok ? 400 : source.status });
    }
    return new Response(bytes, { headers: { 'Content-Type': 'image/webp', Vary: 'Accept' } });
  });
  const load = (request = imageRequest()): Promise<Response> => (
    fetchWithStoredImage(request, env, { kv: storage, sql }, render, fetchOrigin)
  );
  return { entries, fetchOrigin, load, render, sql, storage };
}

describe('Stored product image originals', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('downloads an original once for every size', async () => {
    const { fetchOrigin, load } = fixture();

    for (const width of ['414', '640', '1920']) {
      expect(await (await load(imageRequest(width))).text()).toBe('original bytes');
    }

    expect(fetchOrigin).toHaveBeenCalledExactlyOnceWith(image, expect.objectContaining({ redirect: 'manual' }));
  });

  it('hands the renderer a local path and keeps the size, quality and headers', async () => {
    const { load, render } = fixture();

    await load(imageRequest('828'));

    const [request, renderEnv] = render.mock.calls[0];
    expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({ url: path, w: '828', q: '75' });
    expect(request.headers.get('Accept')).toBe('image/webp');
    expect(renderEnv).toMatchObject({ IMAGES: env.IMAGES });
  });

  it('resizes each size and format once', async () => {
    const { load, render } = fixture();

    for (const width of ['414', '640', '414', '640']) {
      await load(imageRequest(width));
    }
    const repeat = await load(imageRequest('414'));
    expect(await repeat.text()).toBe('original bytes');
    expect(repeat.headers.get('Content-Type')).toBe('image/webp');
    expect(repeat.headers.get('Vary')).toBe('Accept');
    expect(render).toHaveBeenCalledTimes(2);

    await load(imageRequest('414', image, { headers: { Accept: 'image/jpeg' } }));
    expect(render).toHaveBeenCalledTimes(3);
  });

  it('still serves a stored size after the original expires unchanged', async () => {
    const { fetchOrigin, load, render } = fixture();
    await load();
    vi.setSystemTime(Date.now() + 40 * day);

    expect(await (await load()).text()).toBe('original bytes');

    expect(fetchOrigin).toHaveBeenCalledTimes(2);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('leaves room for saved pages once the storage is filling up', async () => {
    const { entries, load, render, sql } = fixture();
    sql.databaseSize = 700 * 1024 * 1024;

    await load();
    expect(await (await load()).text()).toBe('original bytes');

    expect(render).toHaveBeenCalledTimes(2);
    expect([...entries.keys()]).toEqual([expect.stringContaining('product-image-original/')]);
  });

  it('does not store a quota fallback or a failed render', async () => {
    const { load, render } = fixture();
    render
      .mockResolvedValueOnce(new Response('original bytes', {
        headers: { 'Content-Type': 'image/webp', 'X-PopBox-Image-Fallback': 'quota' },
      }))
      .mockResolvedValueOnce(new Response(null, { status: 400 }));

    expect((await load()).headers.get('X-PopBox-Image-Fallback')).toBe('quota');
    expect((await load()).status).toBe(400);
    expect((await load()).headers.get('X-PopBox-Image-Fallback')).toBeNull();

    expect(render).toHaveBeenCalledTimes(3);
  });

  it.each([
    imageRequest('640', image.replace('storage.example.com', 'unrelated.example.com')),
    imageRequest('640', image.replace('/object/public/', '/object/sign/') + '?token=fixture'),
    imageRequest('640', '/store-logo.png'),
    imageRequest('640', image, { method: 'HEAD' }),
    new Request(`${imageRequest().url}&url=${encodeURIComponent(image)}`),
    new Request('https://www.popboxstudio.com/products'),
  ])('leaves other requests unchanged', async (request) => {
    const { load, render, storage } = fixture();
    render.mockResolvedValue(new Response('page'));

    await load(request);

    expect(render).toHaveBeenCalledExactlyOnceWith(request, env);
    expect(storage.get).not.toHaveBeenCalled();
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('refreshes an original after seven days', async () => {
    const { fetchOrigin, load } = fixture();
    await load();
    fetchOrigin.mockImplementation(async () => original('replaced bytes'));

    vi.setSystemTime(Date.now() + 7 * day - 1);
    expect(await (await load()).text()).toBe('original bytes');
    vi.setSystemTime(Date.now() + 1);
    expect(await (await load()).text()).toBe('replaced bytes');
    expect(await (await load()).text()).toBe('replaced bytes');

    expect(fetchOrigin).toHaveBeenCalledTimes(2);
  });

  it.each([402, 429, 503])('serves the expired copy while Supabase returns %i', async (status) => {
    const { fetchOrigin, load } = fixture();
    await load();
    vi.setSystemTime(Date.now() + 8 * day);
    fetchOrigin.mockResolvedValue(new Response(null, { status }));

    const response = await load();

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('original bytes');
  });

  it('serves the expired copy when Supabase is unreachable', async () => {
    const { fetchOrigin, load } = fixture();
    await load();
    vi.setSystemTime(Date.now() + 8 * day);
    fetchOrigin.mockRejectedValue(new TypeError('network failure'));

    expect(await (await load()).text()).toBe('original bytes');
  });

  it('drops an expired copy once the image is deleted', async () => {
    const { entries, fetchOrigin, load } = fixture();
    await load();
    vi.setSystemTime(Date.now() + 8 * day);
    fetchOrigin.mockResolvedValue(new Response(null, { status: 400 }));

    expect((await load()).status).toBe(400);
    // The resized copies go with it.
    expect(entries.size).toBe(0);
  });

  it('does not store errors, empty bodies or other content types', async () => {
    const { fetchOrigin, load, storage } = fixture();
    fetchOrigin
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(original(''))
      .mockResolvedValueOnce(new Response('<html>', { headers: { 'Content-Type': 'text/html' } }));

    expect((await load()).status).toBe(503);
    await load();
    await load();

    expect(storage.put).not.toHaveBeenCalled();
  });

  it('reports an origin timeout and rethrows other failures without a stored copy', async () => {
    const { fetchOrigin, load } = fixture();
    fetchOrigin
      .mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'))
      .mockRejectedValueOnce(new TypeError('network failure'));

    expect((await load()).status).toBe(504);
    await expect(load()).rejects.toThrow('network failure');
  });

  describe('public photo links', () => {
    const link = 'https://www.popboxstudio.com/media/product-images/products/product-id/front.jpg';

    it('serves the stored original that the store pages use', async () => {
      const { fetchOrigin, load, render } = fixture();
      fetchOrigin.mockImplementation(async () => new Response('original bytes', {
        headers: { 'Content-Type': 'image/jpeg', ETag: '"photo"', 'Set-Cookie': 'a=b' },
      }));
      await load();
      render.mockClear();

      for (const url of [link, `${link}?v=2`]) {
        const response = await load(new Request(url));
        expect(response.status).toBe(200);
        expect(await response.text()).toBe('original bytes');
        expect(Object.fromEntries(response.headers)).toEqual({
          'cache-control': 'public, max-age=3600',
          'content-disposition': 'inline',
          'content-length': '14',
          'content-type': 'image/jpeg',
          etag: '"photo"',
          'x-content-type-options': 'nosniff',
          'x-robots-tag': 'all',
        });
      }

      expect(fetchOrigin).toHaveBeenCalledExactlyOnceWith(image, expect.anything());
      expect(render).not.toHaveBeenCalled();
    });

    it('downloads a copy saved without its headers once more', async () => {
      const { entries, fetchOrigin, load } = fixture();
      await load(new Request(link));
      for (const entry of entries.values()) {
        delete (entry as { headers?: unknown }).headers;
      }

      await load(new Request(link));
      expect((await load(new Request(link))).headers.get('Content-Type')).toBe('image/jpeg');

      expect(fetchOrigin).toHaveBeenCalledTimes(2);
    });

    it('keeps serving an expired photo while Supabase is restricted', async () => {
      const { fetchOrigin, load } = fixture();
      await load(new Request(link));
      vi.setSystemTime(Date.now() + 8 * day);
      fetchOrigin.mockResolvedValue(new Response(null, { status: 402 }));

      const response = await load(new Request(link));

      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('image/jpeg');
    });

    it.each([
      ['missing', async () => new Response(null, { status: 400 })],
      ['not a photo', async () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } })],
      ['unreachable', async () => { throw new TypeError('network failure'); }],
    ])('lets the route answer when the photo is %s', async (_reason, origin) => {
      const { fetchOrigin, load, render, storage } = fixture();
      fetchOrigin.mockImplementation(origin);
      render.mockResolvedValue(new Response(null, { status: 308 }));
      const request = new Request(link);

      expect((await load(request)).status).toBe(308);

      expect(render).toHaveBeenCalledExactlyOnceWith(request, env);
      expect(storage.put).not.toHaveBeenCalled();
    });

    it.each([
      new Request(link, { method: 'HEAD' }),
      new Request(link.replace('/products/', '/private/')),
      new Request(link.replace('front.jpg', 'front%20photo.jpg')),
    ])('leaves other photo links to the route', async (request) => {
      const { fetchOrigin, load, render } = fixture();
      render.mockResolvedValue(new Response('route'));

      await load(request);

      expect(render).toHaveBeenCalledExactlyOnceWith(request, env);
      expect(fetchOrigin).not.toHaveBeenCalled();
    });
  });

  it('still serves the image when storage fails', async () => {
    const { load, storage } = fixture();
    storage.get.mockImplementation(() => { throw new Error('storage unavailable'); });
    storage.put.mockImplementation(() => { throw new Error('database or disk is full: SQLITE_FULL'); });

    expect(await (await load()).text()).toBe('original bytes');
  });
});
