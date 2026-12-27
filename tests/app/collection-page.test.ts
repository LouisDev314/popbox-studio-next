import { render, screen } from '@testing-library/react';
import { captureException } from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CollectionSlugPage, { generateMetadata } from '@/app/(store)/collections/[slug]/page';
import CollectionLayout from '@/app/(store)/collections/[slug]/layout';
import ProductsPageClient from '@/app/(store)/products/products-page-client';
import {
  getPublicApiErrorStatus,
  getPublicCollections,
  getPublicListingTags,
  getPublicProductsPage,
  getPublicTagFacets,
  getPublicTags,
  isPastLastListingPage,
} from '@/lib/api/public-storefront';

const navigationMocks = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

vi.mock('next/navigation', () => ({
  notFound: navigationMocks.notFound,
}));

vi.mock('@/lib/api/public-storefront', () => ({
  getPublicApiErrorStatus: vi.fn(),
  getPublicCollections: vi.fn(),
  getPublicProductsPage: vi.fn(),
  getPublicListingTags: vi.fn(),
  getPublicTagFacets: vi.fn(),
  getPublicTags: vi.fn(),
  isPastLastListingPage: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));
vi.mock('@/app/(store)/products/products-page-client', () => ({ default: vi.fn(() => null) }));

const KUROMI = { id: 'kuromi-id', name: 'Kuromi', slug: 'kuromi', tagType: 'character', description: 'Kuromi plush and keychains.' };

describe('collection page metadata', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getPublicTags).mockResolvedValue([]);
    vi.mocked(getPublicTagFacets).mockResolvedValue([]);
  });

  it('terminates metadata resolution for inactive or missing collections', async () => {
    vi.mocked(getPublicCollections).mockResolvedValue([]);

    await expect(generateMetadata({
      params: Promise.resolve({ slug: 'missing-collection' }),
      searchParams: Promise.resolve({}),
    })).rejects.toThrow('NEXT_NOT_FOUND');

    expect(navigationMocks.notFound).toHaveBeenCalledOnce();
  });

  it('terminates the collection layout before its loading boundary', async () => {
    navigationMocks.notFound.mockClear();
    vi.mocked(getPublicCollections).mockResolvedValue([]);

    await expect(CollectionLayout({
      children: null,
      params: Promise.resolve({ slug: 'missing-collection' }),
    })).rejects.toThrow('NEXT_NOT_FOUND');

    expect(navigationMocks.notFound).toHaveBeenCalledOnce();
  });

  it.each([429, 503, null])('renders temporary unavailability for upstream status %s without a false 404', async (status) => {
    const error = new Error(status === null ? 'Request timed out' : 'Upstream unavailable');
    vi.mocked(getPublicCollections).mockRejectedValueOnce(error);
    vi.mocked(getPublicApiErrorStatus).mockReturnValueOnce(status);

    render(await CollectionSlugPage({
      params: Promise.resolve({ slug: 'featured' }),
      searchParams: Promise.resolve({ type: 'kuji', sort: 'price_asc' }),
    }));

    expect(screen.getByRole('heading', { name: 'Collection temporarily unavailable' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Try Again' })).toHaveAttribute('href', '/collections/featured?type=kuji&sort=price_asc');
    expect(navigationMocks.notFound).not.toHaveBeenCalled();
    expect(getPublicProductsPage).not.toHaveBeenCalled();
    expect(captureException).toHaveBeenCalledWith(error, {
      tags: { operation: 'storefront.collections', upstream_status: String(status ?? 'unknown') },
    });
  });

  it.each([
    { isPastLast: false, index: true },
    { isPastLast: true, index: false },
  ])('indexes page 2 only when it has products: %o', async ({ isPastLast, index }) => {
    vi.mocked(getPublicCollections).mockResolvedValueOnce([{
      id: 'sanrio-id', name: 'Sanrio', slug: 'sanrio', description: null, isActive: true, sortOrder: 0,
    }]);
    vi.mocked(isPastLastListingPage).mockResolvedValueOnce(isPastLast);

    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: 'sanrio' }),
      searchParams: Promise.resolve({ page: '2' }),
    });

    expect(isPastLastListingPage).toHaveBeenCalledWith({ collection: 'sanrio', page: 2 });
    expect(metadata.title).toBe('Sanrio Merch in Canada, Page 2');
    expect(metadata.robots).toMatchObject({ index });
  });

  it('keeps unavailable metadata noindex', async () => {
    vi.mocked(getPublicCollections).mockRejectedValueOnce(new Error('Unavailable'));

    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: 'featured' }),
      searchParams: Promise.resolve({}),
    });

    expect(metadata.robots).toMatchObject({ index: false });
  });

  it('keeps true missing collections as 404s after a successful taxonomy read', async () => {
    vi.mocked(getPublicCollections).mockResolvedValueOnce([]);

    await expect(CollectionSlugPage({
      params: Promise.resolve({ slug: 'missing' }),
      searchParams: Promise.resolve({}),
    })).rejects.toThrow('NEXT_NOT_FOUND');

    expect(captureException).not.toHaveBeenCalled();
  });

  it.each([
    { slug: 'featured', apiSort: undefined, menuSort: 'featured' },
    { slug: 'plush', apiSort: 'newest', menuSort: 'newest' },
  ])('sorts $slug the way its menu says before a sort is picked', async ({ slug, apiSort, menuSort }) => {
    vi.mocked(getPublicCollections).mockResolvedValueOnce([{
      id: `${slug}-id`, name: slug, slug, description: null, isActive: true, sortOrder: 0,
    }]);
    vi.mocked(getPublicProductsPage).mockResolvedValueOnce({ items: [], nextCursor: null });
    vi.mocked(getPublicListingTags).mockResolvedValueOnce([]);

    render(await CollectionSlugPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) }));

    expect(getPublicProductsPage).toHaveBeenLastCalledWith(expect.objectContaining({ collection: slug, sort: apiSort }));
    expect(ProductsPageClient).toHaveBeenLastCalledWith(expect.objectContaining({ initialSort: menuSort }), undefined);
  });

  it('retains empty products and URL-driven filters when a valid collection loads', async () => {
    vi.mocked(getPublicCollections).mockResolvedValueOnce([{
      id: 'featured-id', name: 'Featured', slug: 'featured', description: null, isActive: true, sortOrder: 0,
    }]);
    vi.mocked(getPublicProductsPage).mockResolvedValueOnce({ items: [], nextCursor: null });
    vi.mocked(getPublicListingTags).mockRejectedValueOnce(new Error('Tags unavailable'));

    render(await CollectionSlugPage({
      params: Promise.resolve({ slug: 'featured' }),
      searchParams: Promise.resolve({ type: 'kuji', sort: 'price_asc', tag: 'anime' }),
    }));

    expect(getPublicProductsPage).toHaveBeenCalledWith(expect.objectContaining({ collection: 'featured', type: 'kuji', sort: 'price_asc', tag: 'anime' }));
    // Filter options are scoped to the same listing, so they only offer tags that have products here.
    expect(getPublicListingTags).toHaveBeenCalledWith({ collection: 'featured', tag: 'anime', type: 'kuji' });
    expect(ProductsPageClient).toHaveBeenCalledWith(expect.objectContaining({
      availableTags: [], initialPage: { items: [], nextCursor: null }, initialType: 'kuji', initialSort: 'price_asc', initialTags: ['anime'],
    }), undefined);
  });

  describe('character, series and brand pages', () => {
    beforeEach(() => {
      vi.mocked(getPublicCollections).mockResolvedValue([]);
      vi.mocked(getPublicTags).mockResolvedValue([KUROMI]);
      vi.mocked(getPublicTagFacets).mockResolvedValue([{ ...KUROMI, productCount: 7 }]);
      vi.mocked(getPublicProductsPage).mockResolvedValue({ items: [], nextCursor: null });
    });

    const getMetadata = (searchParams = {}) => generateMetadata({
      params: Promise.resolve({ slug: 'kuromi' }),
      searchParams: Promise.resolve(searchParams),
    });

    it('describes the page with the tag’s own intro', async () => {
      const metadata = await getMetadata();

      expect(metadata.title).toBe('Kuromi Merch in Canada');
      expect(metadata.description).toBe('Kuromi plush and keychains.');
      expect(metadata.robots).toMatchObject({ index: true });
    });

    it('keeps a page with one product out of search results', async () => {
      vi.mocked(getPublicTagFacets).mockResolvedValue([{ ...KUROMI, productCount: 1 }]);

      expect((await getMetadata()).robots).toMatchObject({ index: false });
    });

    it('stays in search results while the product counts can’t be loaded', async () => {
      vi.mocked(getPublicTagFacets).mockRejectedValue(new Error('Unavailable'));

      expect((await getMetadata()).robots).toMatchObject({ index: true });
    });

    it('finds a new tag that only the product counts list so far', async () => {
      vi.mocked(getPublicTags).mockResolvedValue([]);

      expect((await getMetadata()).title).toBe('Kuromi Merch in Canada');
    });

    it('has no page for a category tag', async () => {
      vi.mocked(getPublicTags).mockResolvedValue([{ ...KUROMI, tagType: 'category' }]);

      await expect(getMetadata()).rejects.toThrow('NEXT_NOT_FOUND');
    });

    it('lists the tag’s products without filters and ignores filter params', async () => {
      render(await CollectionSlugPage({
        params: Promise.resolve({ slug: 'kuromi' }),
        searchParams: Promise.resolve({ sort: 'price_asc', tag: 'anime', type: 'kuji' }),
      }));

      expect(getPublicProductsPage).toHaveBeenCalledWith(expect.objectContaining({ sort: 'price_asc', tag: 'kuromi' }));
      expect(vi.mocked(getPublicProductsPage).mock.calls[0]?.[0]).not.toMatchObject({ type: 'kuji' });
      expect(getPublicListingTags).not.toHaveBeenCalled();
      expect(ProductsPageClient).toHaveBeenCalledWith(expect.objectContaining({
        hasFilters: false, headingTitle: 'Kuromi', initialTags: [], intro: 'Kuromi plush and keychains.',
      }), undefined);
    });

    it('shows the intro on the first page only', async () => {
      render(await CollectionSlugPage({
        params: Promise.resolve({ slug: 'kuromi' }),
        searchParams: Promise.resolve({ page: '2' }),
      }));

      expect(vi.mocked(ProductsPageClient).mock.calls[0]?.[0].intro).toBeFalsy();
    });
  });
});
