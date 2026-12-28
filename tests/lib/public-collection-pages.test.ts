import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addCollectionPagePhotos,
  getPublicCategoryPages,
  getPublicCharacterAndSeriesPages,
} from '@/lib/api/public-collection-pages';
import {
  getPublicCollections,
  getPublicProductBySlug,
  getPublicProductsPage,
  getPublicTagFacets,
  getPublicTags,
} from '@/lib/api/public-storefront';
import type { IProduct, IProductCard } from '@/interfaces/product';
import type { TCollectionPage } from '@/lib/collection-pages';
import { createProductCard } from '@/tests/fixtures';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/public-storefront', () => ({
  getPublicCollections: vi.fn(),
  getPublicProductBySlug: vi.fn(),
  getPublicProductsPage: vi.fn(),
  getPublicTagFacets: vi.fn(),
  getPublicTags: vi.fn(),
}));

function createCollection(slug: string, sortOrder: number, isActive = true) {
  return { id: slug, name: slug, slug, description: null, isActive, sortOrder };
}

function createTag(slug: string, tagType: string) {
  return { id: slug, name: slug, slug, tagType };
}

describe('getPublicCategoryPages', () => {
  beforeEach(() => {
    vi.mocked(getPublicCollections).mockResolvedValue([
      createCollection('keychains-charms', 4),
      createCollection('plush', 3),
      createCollection('featured', 0),
      createCollection('sanrio', 1),
      createCollection('chiikawa', 2),
      createCollection('figures', 5, false),
    ]);
  });

  it('keeps only active product categories, in the store order', async () => {
    vi.mocked(getPublicTags).mockResolvedValue([createTag('sanrio', 'brand'), createTag('chiikawa', 'series')]);

    expect((await getPublicCategoryPages()).map((page) => page.slug)).toEqual(['plush', 'keychains-charms']);
  });

  it('keeps a collection that shares its address with a category tag', async () => {
    vi.mocked(getPublicTags).mockResolvedValue([
      createTag('sanrio', 'brand'),
      createTag('chiikawa', 'series'),
      createTag('plush', 'category'),
    ]);

    expect((await getPublicCategoryPages()).map((page) => page.slug)).toContain('plush');
  });
});

describe('getPublicCharacterAndSeriesPages', () => {
  it('lists characters before series, biggest first, with 2 or more products or picked by the store', async () => {
    vi.mocked(getPublicTagFacets).mockResolvedValue([
      { ...createTag('sanrio', 'brand'), productCount: 61 },
      { ...createTag('naruto', 'series'), productCount: 1 },
      { ...createTag('oshi-no-ko', 'series'), productCount: 1 },
      { ...createTag('chiikawa', 'series'), productCount: 2 },
      { ...createTag('usahana', 'character'), productCount: 3 },
      { ...createTag('kuromi', 'character'), productCount: 7 },
      { ...createTag('honkai-star-rail', 'series'), productCount: 4 },
    ]);

    expect((await getPublicCharacterAndSeriesPages()).map((page) => page.slug)).toEqual([
      'kuromi', 'usahana', 'honkai-star-rail', 'chiikawa', 'oshi-no-ko',
    ]);
  });
});

describe('addCollectionPagePhotos', () => {
  const createPage = (slug: string): TCollectionPage => ({ description: null, kind: 'tag', name: slug, slug });
  const createImages = (...urls: string[]): IProductCard['images'] => urls.map((url, index) => ({
    id: url, storageKey: url, altText: null, sortOrder: index, url,
  }));

  beforeEach(() => {
    vi.mocked(getPublicProductBySlug).mockReset().mockRejectedValue(new Error('Not found'));
    vi.mocked(getPublicProductsPage).mockReset().mockResolvedValue({ items: [], nextCursor: null });
  });

  it('uses the picked prize photo, with its crop', async () => {
    vi.mocked(getPublicProductBySlug).mockResolvedValue({
      ...createProductCard({ images: createImages('/poster.webp') }),
      kujiPrizes: [{ prizeCode: 'A', imageUrl: '/conan-plush.webp' }],
    } as IProduct);

    const [card] = await addCollectionPagePhotos([createPage('detective-conan')]);

    expect(card.photo).toMatchObject({ url: '/conan-plush.webp', zoom: expect.any(Number) });
    expect(getPublicProductsPage).not.toHaveBeenCalled();
  });

  it('uses a regular product before a kuji when the picked product is gone or none was picked', async () => {
    vi.mocked(getPublicProductsPage).mockResolvedValue({
      items: [
        createProductCard({ productType: 'kuji', images: createImages('/poster.webp') }),
        createProductCard({ productType: 'standard', images: createImages('/plush.webp') }),
      ],
      nextCursor: null,
    });

    const cards = await addCollectionPagePhotos([createPage('kuromi'), createPage('new-character')]);

    expect(cards.map((card) => card.photo)).toEqual([{ url: '/plush.webp' }, { url: '/plush.webp' }]);
  });

  it('keeps the page without a photo when nothing can be loaded', async () => {
    vi.mocked(getPublicProductsPage).mockRejectedValue(new Error('Unavailable'));

    expect(await addCollectionPagePhotos([createPage('kuromi')])).toEqual([{ ...createPage('kuromi'), photo: null }]);
  });
});
