import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPublicCategoryPages, getPublicCharacterAndSeriesPages } from '@/lib/api/public-collection-pages';
import { getPublicCollections, getPublicTagFacets, getPublicTags } from '@/lib/api/public-storefront';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/public-storefront', () => ({
  getPublicCollections: vi.fn(),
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
  it('lists characters and series with 2 or more products, biggest first', async () => {
    vi.mocked(getPublicTagFacets).mockResolvedValue([
      { ...createTag('sanrio', 'brand'), productCount: 61 },
      { ...createTag('naruto', 'series'), productCount: 1 },
      { ...createTag('chiikawa', 'series'), productCount: 2 },
      { ...createTag('kuromi', 'character'), productCount: 7 },
      { ...createTag('honkai-star-rail', 'series'), productCount: 4 },
    ]);

    expect((await getPublicCharacterAndSeriesPages()).map((page) => page.slug)).toEqual(['kuromi', 'honkai-star-rail', 'chiikawa']);
  });
});
