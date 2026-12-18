import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SearchResultsPage from '@/app/(store)/search/results/page';
import { getPublicSearchResults } from '@/lib/api/public-storefront';
import { createProductCard } from '../fixtures';

vi.mock('@/lib/api/public-storefront', () => ({
  SEARCH_RESULTS_LIMIT: 50,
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

async function renderPage(q: string) {
  render(await SearchResultsPage({ searchParams: Promise.resolve({ q }) }));
}

describe('search results page', () => {
  beforeEach(() => {
    vi.mocked(getPublicSearchResults).mockReset();
  });

  it('states the exact count when every match fits on the page', async () => {
    vi.mocked(getPublicSearchResults).mockResolvedValue({ items: createResults(12), nextCursor: null });

    await renderPage('chiikawa');

    expect(screen.getByTestId('search-results-summary')).toHaveTextContent('12 results for “chiikawa”');
    expect(screen.queryByRole('link', { name: 'browse all products' })).not.toBeInTheDocument();
  });

  it('says the list is the best matches and points to the catalog when the API cap is reached', async () => {
    vi.mocked(getPublicSearchResults).mockResolvedValue({ items: createResults(50), nextCursor: null });

    await renderPage('figure');

    expect(screen.getByTestId('search-results-summary')).toHaveTextContent('Showing the 50 best matches for “figure”');
    expect(screen.getByRole('link', { name: 'browse all products' })).toHaveAttribute('href', '/products');
  });

  it('offers the catalog when nothing matches', async () => {
    vi.mocked(getPublicSearchResults).mockResolvedValue({ items: [], nextCursor: null });

    await renderPage('zzzz');

    expect(screen.getByText('No matching products found.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse all products' })).toHaveAttribute('href', '/products');
  });
});
