import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addCollectionPagePhotos,
  getPublicCategoryPages,
  getPublicCharacterAndSeriesPages,
} from '@/lib/api/public-collection-pages';
import {
  getPublicCollections,
  getPublicHomepagePhotos,
  getPublicProductsPage,
  getPublicTagFacets,
  getPublicTags,
} from '@/lib/api/public-storefront';
import type { IProductCard } from '@/interfaces/product';
import type { TCollectionPage } from '@/lib/collection-pages';
import { createProductCard } from '@/tests/fixtures';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/public-storefront', () => ({
  getPublicCollections: vi.fn(),
  getPublicHomepagePhotos: vi.fn(),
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
    vi.mocked(getPublicHomepagePhotos).mockReset().mockResolvedValue({ images: [], prizes: [] });
    vi.mocked(getPublicProductsPage).mockReset().mockResolvedValue({ items: [], nextCursor: null });
  });

  it('uses the picked prize photo, with its crop', async () => {
    vi.mocked(getPublicHomepagePhotos).mockResolvedValue({
      images: [{ slug: 'kuji-detective-conan-best-rivals-collection', url: '/poster.webp' }],
      prizes: [
        { slug: 'other', prizeCode: 'A', url: '/wrong.webp' },
        { slug: 'kuji-detective-conan-best-rivals-collection', prizeCode: 'A', url: '/conan-plush.webp' },
      ],
    });

    const [card] = await addCollectionPagePhotos([createPage('detective-conan')]);

    expect(card.photo).toMatchObject({ url: '/conan-plush.webp', zoom: expect.any(Number) });
    expect(getPublicProductsPage).not.toHaveBeenCalled();
  });

  it('batches both sections, preserves order and uses the chosen image index and crop', async () => {
    const plush = 'sanrio-baby-plush-mascot-keychain';
    const box = 'skullpanda-winter-symphony-series-plush';
    vi.mocked(getPublicHomepagePhotos).mockResolvedValue({
      images: [
        { slug: plush, url: '/baby.webp' },
        { slug: box, url: '/first.webp' },
        { slug: box, url: '/second.webp' },
      ],
      prizes: [{ slug: 'ichiban-kuji-chiikawa-sweets-shop', prizeCode: 'A', url: '/prize.webp' }],
    });

    const cards = await addCollectionPagePhotos([
      { ...createPage('blind-boxes'), kind: 'collection' },
      createPage('chiikawa'), createPage('plush'), createPage('plush'),
    ]);

    expect(getPublicHomepagePhotos).toHaveBeenCalledExactlyOnceWith(
      ['ichiban-kuji-chiikawa-sweets-shop', plush, box].join(','),
    );
    expect(cards.map((card) => card.photo?.url)).toEqual(['/second.webp', '/prize.webp', '/baby.webp', '/baby.webp']);
    expect(cards[2].photo?.focus).toBe('50% 66%');
    expect(getPublicProductsPage).not.toHaveBeenCalled();
  });

  it('skips the batch when none of the pages have a pick', async () => {
    await addCollectionPagePhotos([createPage('unknown')]);
    expect(getPublicHomepagePhotos).not.toHaveBeenCalled();
    expect(getPublicProductsPage).toHaveBeenCalledWith({ tag: 'unknown' });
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

  it('falls back to the collection listing if the photo request fails', async () => {
    vi.mocked(getPublicHomepagePhotos).mockRejectedValue(new Error('Unavailable'));
    vi.mocked(getPublicProductsPage).mockResolvedValue({
      items: [createProductCard({ images: createImages('/fallback.webp') })],
      nextCursor: null,
    });

    const [card] = await addCollectionPagePhotos([{ ...createPage('plush'), kind: 'collection' }]);

    expect(getPublicProductsPage).toHaveBeenCalledWith({ collection: 'plush' });
    expect(card.photo).toEqual({ url: '/fallback.webp' });
  });

  it('keeps every link and stops after one failed group of fallback lookups', async () => {
    vi.mocked(getPublicHomepagePhotos).mockRejectedValue(new Error('Unavailable'));
    vi.mocked(getPublicProductsPage).mockRejectedValue(new Error('Unavailable'));

    const pages = ['kuromi', 'chiikawa', 'pompompurin', 'usahana', 'new-character'].map(createPage);

    expect(await addCollectionPagePhotos(pages)).toEqual(pages.map((page) => ({ ...page, photo: null })));
    expect(getPublicProductsPage).toHaveBeenCalledTimes(3);
  });
});
