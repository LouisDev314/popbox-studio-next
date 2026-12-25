import { beforeEach, describe, expect, it, vi } from 'vitest';
import sitemap from '@/app/sitemap';
import type { IProductListPage } from '@/interfaces/product';
import {
  getPublicCollections,
  getPublicProductsPage,
  getPublicTagFacets,
} from '@/lib/api/public-storefront';
import { createProductCard } from '@/tests/fixtures';

vi.mock('@/configs/public-env', () => ({
  default: () => ({
    siteUrl: 'https://www.popboxstudio.com',
    apiBaseUrl: 'http://backend.example.com',
  }),
}));

vi.mock('next/cache', () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(callback: T) => callback,
}));

vi.mock('@/lib/api/public-storefront', () => ({
  getPublicCollections: vi.fn(),
  getPublicProductsPage: vi.fn(),
  getPublicTagFacets: vi.fn(),
  getPublicTags: vi.fn(),
}));

function createSitemapProduct(
  overrides: Parameters<typeof createProductCard>[0] = {},
): IProductListPage['items'][number] {
  return createProductCard(overrides);
}

describe('sitemap', () => {
  beforeEach(() => {
    vi.mocked(getPublicCollections).mockReset();
    vi.mocked(getPublicProductsPage).mockReset();
    vi.mocked(getPublicTagFacets).mockReset();
    vi.mocked(getPublicTagFacets).mockResolvedValue([]);
  });

  it('includes core pages, active collections, active products, deduped urls, and product lastModified', async () => {
    vi.mocked(getPublicCollections).mockResolvedValue([
      {
        description: null,
        id: 'collection-1',
        isActive: true,
        name: 'Featured',
        slug: 'featured',
        sortOrder: 0,
      },
      {
        description: null,
        id: 'collection-2',
        isActive: false,
        name: 'Draft',
        slug: 'draft',
        sortOrder: 1,
      },
    ]);
    vi.mocked(getPublicProductsPage).mockResolvedValue({
      items: [
        createSitemapProduct({
          slug: 'kuji-cardcaptor-sakura-25th-anniversary',
          updatedAt: '2026-07-10T01:41:45.871Z',
        }),
        createSitemapProduct({
          id: 'product-2',
          name: 'Second Figure',
          slug: 'second-figure',
          updatedAt: '2026-04-03T11:30:00.000Z',
        }),
        createSitemapProduct({
          id: 'product-3',
          name: 'Archived Figure',
          slug: 'archived-figure',
          status: 'archived',
          updatedAt: '2026-04-04T10:00:00.000Z',
        }),
        createSitemapProduct({
          id: 'product-4',
          name: 'Draft Figure',
          slug: 'draft-figure',
          status: 'draft',
          updatedAt: '2026-04-05T10:00:00.000Z',
        }),
        createSitemapProduct({
          slug: 'kuji-cardcaptor-sakura-25th-anniversary',
          updatedAt: '2026-07-10T01:41:45.871Z',
        }),
      ],
      nextCursor: null,
    });

    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);
    const productEntry = entries.find(
      (entry) => entry.url === 'https://www.popboxstudio.com/products/kuji-cardcaptor-sakura-25th-anniversary',
    );
    const secondProductEntry = entries.find((entry) => entry.url === 'https://www.popboxstudio.com/products/second-figure');
    const staticEntry = entries.find((entry) => entry.url === 'https://www.popboxstudio.com/');
    const collectionEntry = entries.find((entry) => entry.url === 'https://www.popboxstudio.com/collections/featured');

    expect(urls).toContain('https://www.popboxstudio.com/');
    expect(urls).toContain('https://www.popboxstudio.com/products');
    expect(urls).toContain('https://www.popboxstudio.com/products?type=kuji');
    expect(urls).toContain('https://www.popboxstudio.com/collections/featured');
    expect(urls).not.toContain('https://www.popboxstudio.com/collections/draft');
    expect(urls).not.toContain('https://www.popboxstudio.com/products/archived-figure');
    expect(urls).not.toContain('https://www.popboxstudio.com/products/draft-figure');
    expect(
      urls.filter(
        (url) => url === 'https://www.popboxstudio.com/products/kuji-cardcaptor-sakura-25th-anniversary',
      ),
    ).toHaveLength(1);
    expect(productEntry?.lastModified).toEqual(new Date('2026-07-10T01:41:45.871Z'));
    expect(secondProductEntry?.lastModified).toEqual(new Date('2026-04-03T11:30:00.000Z'));
    expect(staticEntry).not.toHaveProperty('lastModified');
    expect(collectionEntry).not.toHaveProperty('lastModified');
  });

  it('returns only core URLs on a cold collections failure rather than caching a partial catalog', async () => {
    vi.mocked(getPublicCollections).mockRejectedValue(new Error('collections unavailable'));
    vi.mocked(getPublicProductsPage).mockResolvedValue({
      items: [
        createSitemapProduct({
          id: 'product-3',
          name: 'Fallback Figure',
          slug: 'fallback-figure',
          updatedAt: '2026-04-04T10:00:00.000Z',
        }),
      ],
      nextCursor: null,
    });

    const entries = await sitemap();

    expect(entries.map((entry) => entry.url)).toContain('https://www.popboxstudio.com/products');
    expect(entries.map((entry) => entry.url)).not.toContain('https://www.popboxstudio.com/products/fallback-figure');
    expect(getPublicProductsPage).not.toHaveBeenCalled();
  });

  it('keeps an active product with an invalid timestamp without emitting lastModified', async () => {
    vi.mocked(getPublicCollections).mockResolvedValue([]);
    vi.mocked(getPublicProductsPage).mockResolvedValue({
      items: [
        createSitemapProduct({
          id: 'product-invalid-date',
          name: 'Invalid Date Figure',
          slug: 'invalid-date-figure',
          updatedAt: 'not-a-date',
        }),
      ],
      nextCursor: null,
    });

    const entries = await sitemap();
    const productEntry = entries.find(
      (entry) => entry.url === 'https://www.popboxstudio.com/products/invalid-date-figure',
    );

    expect(productEntry).toBeDefined();
    expect(productEntry).not.toHaveProperty('lastModified');
  });

  it('cancels origin requests and discards partial traversal after a later page fails', async () => {
    vi.mocked(getPublicCollections).mockResolvedValue([]);
    vi.mocked(getPublicProductsPage)
      .mockResolvedValueOnce({ items: [createSitemapProduct({ slug: 'partial' })], nextCursor: 'page-2' })
      .mockRejectedValueOnce(new Error('origin timeout'));

    const entries = await sitemap();

    expect(entries.some(({ url }) => url.endsWith('/partial'))).toBe(false);
    expect(getPublicCollections).toHaveBeenCalledWith({ signal: expect.any(AbortSignal), timeout: 5000 });
    expect(getPublicProductsPage).toHaveBeenLastCalledWith(
      { cursor: 'page-2' },
      { signal: expect.any(AbortSignal), timeout: 5000 },
    );
  });

  it('stops a repeated cursor without returning partial catalog entries', async () => {
    vi.mocked(getPublicCollections).mockResolvedValue([]);
    vi.mocked(getPublicProductsPage).mockResolvedValue({
      items: [createSitemapProduct({ slug: 'partial' })], nextCursor: 'repeated',
    });

    expect((await sitemap()).some(({ url }) => url.endsWith('/partial'))).toBe(false);
    expect(getPublicProductsPage).toHaveBeenCalledTimes(2);
  });

  it('lists character, series and brand pages that have at least two products', async () => {
    vi.mocked(getPublicCollections).mockResolvedValue([
      { description: null, id: 'collection-1', isActive: true, name: 'Sanrio', slug: 'sanrio', sortOrder: 0 },
    ]);
    vi.mocked(getPublicTagFacets).mockResolvedValue([
      { id: 'tag-1', name: 'Kuromi', slug: 'kuromi', tagType: 'character', productCount: 7 },
      { id: 'tag-2', name: 'Digimon', slug: 'digimon', tagType: 'series', productCount: 2 },
      { id: 'tag-3', name: 'Naruto', slug: 'naruto', tagType: 'series', productCount: 1 },
      { id: 'tag-4', name: 'Sanrio', slug: 'sanrio', tagType: 'brand', productCount: 63 },
      { id: 'tag-5', name: 'Plushies', slug: 'plushies', tagType: 'category', productCount: 9 },
    ]);
    vi.mocked(getPublicProductsPage).mockResolvedValue({ items: [], nextCursor: null });

    const paths = (await sitemap()).map(({ url }) => new URL(url).pathname).filter((path) => path.startsWith('/collections'));

    expect(paths).toEqual(['/collections', '/collections/sanrio', '/collections/kuromi', '/collections/digimon']);
  });

  it('lists each product’s photos at the store’s own image address', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    vi.mocked(getPublicCollections).mockResolvedValue([]);
    vi.mocked(getPublicProductsPage).mockResolvedValue({
      items: [createSitemapProduct({
        slug: 'kuromi-plush',
        images: [{ id: 'image-1', storageKey: `products/${id}/kuromi.webp`, altText: null, sortOrder: 0, url: 'https://example.com/kuromi.webp' }],
      })],
      nextCursor: null,
    });

    const entry = (await sitemap()).find(({ url }) => url.endsWith('/products/kuromi-plush'));

    expect(entry?.images).toEqual([`https://www.popboxstudio.com/media/product-images/products/${id}/kuromi.webp`]);
  });
});
