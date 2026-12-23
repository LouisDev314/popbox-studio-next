import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SearchResultsPage from '@/app/(store)/search/results/page';
import { getPublicCollections, getPublicSearchResults } from '@/lib/api/public-storefront';
import { createProductCard } from '../fixtures';

vi.mock('@/lib/api/public-storefront', () => ({
  SEARCH_RESULTS_MAX_PAGE: 100,
  SEARCH_RESULTS_PAGE_SIZE: 24,
  getPublicCollections: vi.fn(),
  getPublicSearchResults: vi.fn(),
}));
vi.mock('@/components/product/product-grid-dense', () => ({
  ProductGridDense: ({ products }: { products: unknown[] }) => <div data-testid="grid">{products.length}</div>,
}));

function createResults(count: number) {
  return Array.from({ length: count }, (_, index) => createProductCard({
    id: `product-${index}`,
    name: `Product ${index}`,
    slug: `product-${index}`,
  }));
}

async function renderPage(searchParams: Record<string, string>) {
  render(await SearchResultsPage({ searchParams: Promise.resolve(searchParams) }));
}

describe('search results page', () => {
  beforeEach(() => {
    vi.mocked(getPublicSearchResults).mockReset();
    vi.mocked(getPublicCollections).mockReset();
    vi.mocked(getPublicCollections).mockResolvedValue([]);
  });

  it('states the result count and shows no pagination when everything fits on one page', async () => {
    vi.mocked(getPublicSearchResults).mockResolvedValue({
      items: createResults(2), nextCursor: null, totalCount: 2, page: 1, pageSize: 24,
    });

    await renderPage({ q: 'chii' });

    expect(getPublicSearchResults).toHaveBeenCalledWith('chii', 1);
    expect(screen.getByTestId('search-results-summary')).toHaveTextContent('2 results for “chii”');
    expect(screen.queryByRole('navigation', { name: 'pagination' })).not.toBeInTheDocument();
  });

  it('pages through large result sets with links that keep the query', async () => {
    vi.mocked(getPublicSearchResults).mockResolvedValue({
      items: createResults(24), nextCursor: null, totalCount: 60, page: 2, pageSize: 24,
    });

    await renderPage({ q: 'one piece', page: '2' });

    expect(getPublicSearchResults).toHaveBeenCalledWith('one piece', 2);
    expect(screen.getByTestId('search-results-summary')).toHaveTextContent('60 results for “one piece” · Page 2 of 3');
    expect(screen.getByRole('link', { name: 'Page 3' })).toHaveAttribute('href', '/search/results?q=one+piece&page=3');
    expect(screen.getByRole('link', { name: 'Page 1' })).toHaveAttribute('href', '/search/results?q=one+piece');
    expect(screen.getByRole('link', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
  });

  it('falls back to the number of items when the API reports no total', async () => {
    vi.mocked(getPublicSearchResults).mockResolvedValue({ items: createResults(5), nextCursor: null });

    await renderPage({ q: 'figure' });

    expect(screen.getByTestId('search-results-summary')).toHaveTextContent('5 results for “figure”');
  });

  it('offers collections, the catalog and a series request when nothing matches', async () => {
    vi.mocked(getPublicSearchResults).mockResolvedValue({ items: [], nextCursor: null, totalCount: 0 });
    vi.mocked(getPublicCollections).mockResolvedValue([
      { id: 'f', name: 'Featured', slug: 'featured', description: null, isActive: true, sortOrder: 0 },
      { id: 'c', name: 'Chiikawa', slug: 'chiikawa', description: null, isActive: true, sortOrder: 1 },
    ]);

    await renderPage({ q: 'zzzz' });

    expect(screen.getByTestId('search-results-summary')).toHaveTextContent('0 results for “zzzz”');
    expect(screen.getByText('No products match “zzzz”.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chiikawa' })).toHaveAttribute('href', '/collections/chiikawa');
    expect(screen.queryByRole('link', { name: 'Featured' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse all products' })).toHaveAttribute('href', '/products');
    expect(screen.getByRole('link', { name: 'Request this series' })).toHaveAttribute('href', '/contact?series=zzzz');
  });

  it('still offers a way forward when collections cannot load', async () => {
    vi.mocked(getPublicSearchResults).mockResolvedValue({ items: [], nextCursor: null, totalCount: 0 });
    vi.mocked(getPublicCollections).mockRejectedValue(new Error('down'));

    await renderPage({ q: 'zzzz' });

    expect(screen.queryByRole('list', { name: 'Popular collections' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request this series' })).toBeInTheDocument();
  });

  it('explains a failed search in plain words with a way to retry', async () => {
    vi.mocked(getPublicSearchResults).mockRejectedValue(new Error('Request failed with status code 400'));

    await renderPage({ q: 'gojo' });

    expect(screen.getByRole('alert')).toHaveTextContent('Search isn’t available right now.');
    expect(screen.queryByText(/failed to fetch/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute('href', '/search/results?q=gojo');
    expect(screen.getByRole('link', { name: 'Browse all products' })).toHaveAttribute('href', '/products');
  });

  it('asks for more characters instead of searching for a one- or two-character query', async () => {
    await renderPage({ q: ' go ' });

    expect(getPublicSearchResults).not.toHaveBeenCalled();
    expect(screen.getByText('Enter at least 3 characters to search.')).toBeInTheDocument();
    expect(screen.queryByTestId('search-results-summary')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Search again' })).toHaveAttribute('href', '/search');
  });

  it('links back to the first page when a page past the end is requested', async () => {
    vi.mocked(getPublicSearchResults).mockResolvedValue({
      items: [], nextCursor: null, totalCount: 30, page: 9, pageSize: 24,
    });

    await renderPage({ q: 'chii', page: '9' });

    expect(screen.getByText('There are no more results for “chii”.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the first page' })).toHaveAttribute('href', '/search/results?q=chii');
  });
});
