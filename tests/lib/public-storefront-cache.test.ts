import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getPublicFilterOptions,
  getPublicHomepagePhotos,
  getPublicListingTags,
  getPublicProductBySlug,
  getPublicProductsPage,
} from '@/lib/api/public-storefront';
import { server } from '../msw/server';

const copies = vi.hoisted(() => new Map<string, unknown>());

// Keeps every copy until the test ends. Expiry and background refresh are Next's own job.
vi.mock('next/cache', () => ({
  unstable_cache: (read: (...args: unknown[]) => Promise<unknown>, keyParts: string[]) => async (...args: unknown[]) => {
    const key = JSON.stringify([keyParts, args]);
    if (!copies.has(key)) copies.set(key, await read(...args));
    return copies.get(key);
  },
}));

const HOUR_MS = 60 * 60 * 1000;
const success = (data: unknown) => HttpResponse.json({ code: 200, success: true, message: 'OK', data });

function countRequests(path: string, answer: () => Response) {
  const requests: string[] = [];
  server.use(http.get(path, ({ request }) => {
    requests.push(new URL(request.url).search);
    return answer();
  }));
  return requests;
}

describe('saved store data', () => {
  beforeEach(() => {
    copies.clear();
    vi.useRealTimers();
  });

  it('caches the photo batch by its requested product slugs', async () => {
    const photos = { images: [{ slug: 'a', url: '/a.webp' }], prizes: [] };
    const requests = countRequests('/api/v1/home/photos', () => success(photos));

    await getPublicHomepagePhotos('a,b');
    await expect(getPublicHomepagePhotos('a,b')).resolves.toEqual(photos);
    await getPublicHomepagePhotos('a,c');

    expect(requests.map((query) => new URLSearchParams(query).get('slugs'))).toEqual(['a,b', 'a,c']);
  });

  it('does not cache an incomplete photo response', async () => {
    const photos = { images: [], prizes: [] };
    let answer: () => Response = () => success({ images: [] });
    const requests = countRequests('/api/v1/home/photos', () => answer());

    await expect(getPublicHomepagePhotos('plush')).rejects.toThrow('Invalid homepage photos response.');
    answer = () => success(photos);
    await expect(getPublicHomepagePhotos('plush')).resolves.toEqual(photos);
    expect(requests).toHaveLength(2);
  });

  it('asks the backend for a product once', async () => {
    const requests = countRequests('/api/v1/products/figure', () => success({ id: 'figure' }));

    await getPublicProductBySlug('figure');

    await expect(getPublicProductBySlug('figure')).resolves.toEqual({ id: 'figure' });
    expect(requests).toHaveLength(1);
  });

  it('does not remember a missing product', async () => {
    let answer: () => Response = () => new HttpResponse(null, { status: 404 });
    countRequests('/api/v1/products/figure', () => answer());
    await expect(getPublicProductBySlug('figure')).rejects.toMatchObject({ response: { status: 404 } });

    answer = () => success({ id: 'figure' });

    await expect(getPublicProductBySlug('figure')).resolves.toEqual({ id: 'figure' });
  });

  it.each([
    ['uses the fresh product', () => success({ id: 'new' }), { id: 'new' }],
    ['keeps the copy while the backend is down', () => new HttpResponse(null, { status: 503 }), { id: 'old' }],
  ])('after a quiet day, %s', async (_what, laterAnswer, expected) => {
    let answer: () => Response = () => success({ id: 'old' });
    countRequests('/api/v1/products/figure', () => answer());
    await getPublicProductBySlug('figure');

    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 25 * HOUR_MS);
    answer = laterAnswer;

    await expect(getPublicProductBySlug('figure')).resolves.toEqual(expected);
  });

  it('after a quiet day, stops showing a product that was taken down', async () => {
    let answer: () => Response = () => success({ id: 'old' });
    countRequests('/api/v1/products/figure', () => answer());
    await getPublicProductBySlug('figure');

    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 25 * HOUR_MS);
    answer = () => new HttpResponse(null, { status: 404 });

    await expect(getPublicProductBySlug('figure')).rejects.toMatchObject({ response: { status: 404 } });
  });

  it.each([
    ['the whole store', {}, 1],
    ['a real collection', { collection: 'sanrio' }, 1],
    ['a real tag', { tag: 'kuromi' }, 1],
    ['a made-up collection', { collection: 'made-up' }, 2],
    ['several tags at once', { tag: 'kuromi,plush' }, 2],
    ['a far page', { page: 500 }, 2],
    ['a cursor', { cursor: 'abc' }, 2],
    ['a price range', { minPriceCents: 2000 }, 2],
    ['what is in stock', { inStock: true as const }, 2],
  ])('for two visits to %s', async (_what, filters, expectedRequests) => {
    server.use(
      http.get('/api/v1/collections', () => success([{ slug: 'sanrio' }])),
      http.get('/api/v1/tags', () => success([{ slug: 'kuromi' }])),
    );
    const requests = countRequests('/api/v1/products', () => success({ items: [] }));

    await getPublicProductsPage(filters);
    await getPublicProductsPage(filters);

    expect(requests).toHaveLength(expectedRequests);
  });

  it('never answers the sitemap from a copy', async () => {
    const requests = countRequests('/api/v1/products', () => success({ items: [] }));

    await getPublicProductsPage({});
    await getPublicProductsPage({}, { timeout: 5_000 });

    expect(requests).toHaveLength(2);
  });

  it('keeps the filter options of each listing apart', async () => {
    const requests = countRequests('/api/v1/tags/facets', () => success([]));

    await getPublicListingTags({ type: 'kuji' });
    await getPublicListingTags({ type: 'kuji' });
    await getPublicListingTags({ type: 'standard' });

    expect(requests).toEqual(['?type=kuji', '?type=standard']);
  });

  it('works without filter options while the backend has none', async () => {
    countRequests('/api/v1/products/filter-options', () => new HttpResponse(null, { status: 404 }));

    await expect(getPublicFilterOptions({ type: 'kuji' })).resolves.toBeNull();
  });
});
