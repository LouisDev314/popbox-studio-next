import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  ProductGridDenseSkeleton: () => <div />,
  ProductGridDense: ({ products }: { products: unknown[] }) => <div data-testid="grid">{products.length}</div>,
}));

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => navigation }));

// jsdom has no PointerEvent; the checkbox primitive dispatches one on click.
vi.stubGlobal('PointerEvent', MouseEvent);
vi.stubGlobal('ResizeObserver', class {
  observe = vi.fn();
  disconnect = vi.fn();
});

const NO_FILTERS = { inStock: false, price: undefined, sort: undefined, tags: [], type: undefined };
const TAG_FACETS = [
  { id: 't1', name: 'Pop Mart', slug: 'pop-mart', tagType: 'brand', productCount: 3 },
  { id: 't2', name: 'Chiikawa', slug: 'chiikawa', tagType: 'series', productCount: 2 },
];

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
    navigation.push.mockReset();
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.mocked(getPublicCollections).mockReset();
    vi.mocked(getPublicCollections).mockResolvedValue([]);
  });

  it('states the result count and shows no pagination when everything fits on one page', async () => {
    vi.mocked(getPublicSearchResults).mockResolvedValue({
      items: createResults(2), nextCursor: null, totalCount: 2, page: 1, pageSize: 24,
    });

    await renderPage({ q: 'chii' });

    expect(getPublicSearchResults).toHaveBeenCalledWith('chii', 1, NO_FILTERS);
    expect(screen.getByTestId('search-results-summary')).toHaveTextContent('2 results for “chii”');
    expect(screen.queryByRole('navigation', { name: 'pagination' })).not.toBeInTheDocument();
  });

  it('pages through large result sets with links that keep the query', async () => {
    vi.mocked(getPublicSearchResults).mockResolvedValue({
      items: createResults(24), nextCursor: null, totalCount: 60, page: 2, pageSize: 24,
    });

    await renderPage({ q: 'one piece', page: '2' });

    expect(getPublicSearchResults).toHaveBeenCalledWith('one piece', 2, NO_FILTERS);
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

  describe('sorting and filters', () => {
    const sidebar = () => within(screen.getByRole('complementary'));

    beforeEach(() => {
      vi.mocked(getPublicSearchResults).mockResolvedValue({
        items: createResults(24), nextCursor: null, totalCount: 60, page: 1, pageSize: 24, tagFacets: TAG_FACETS,
      });
    });

    it('reads every choice from the address and keeps it in the page links', async () => {
      await renderPage({ q: 'plush', sort: 'price_asc', type: 'standard', tag: 'pop-mart,chiikawa', price: '20-40', stock: 'in' });

      expect(getPublicSearchResults).toHaveBeenCalledWith('plush', 1, {
        inStock: true, price: '20-40', sort: 'price_asc', tags: ['pop-mart', 'chiikawa'], type: 'standard',
      });
      expect(screen.getByRole('link', { name: 'Page 2' })).toHaveAttribute(
        'href',
        '/search/results?q=plush&type=standard&tag=chiikawa%2Cpop-mart&price=20-40&stock=in&sort=price_asc&page=2',
      );
      expect(screen.getByRole('button', { name: /^Filters/ })).toHaveTextContent('5');
      expect(sidebar().getByRole('checkbox', { name: 'In stock only' })).toBeChecked();
      expect(sidebar().getByRole('button', { name: '$20 to $40' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('ignores choices it does not know', async () => {
      await renderPage({ q: 'plush', sort: 'trending', type: 'x', price: '5', stock: 'maybe' });

      expect(getPublicSearchResults).toHaveBeenCalledWith('plush', 1, NO_FILTERS);
    });

    it('adds a filter to the others and starts again at the first page', async () => {
      await renderPage({ q: 'plush', tag: 'pop-mart', page: '2' });

      await userEvent.click(sidebar().getByRole('checkbox', { name: 'Chiikawa' }));
      await userEvent.click(sidebar().getByRole('button', { name: 'Under $20' }));
      await userEvent.click(sidebar().getByRole('checkbox', { name: 'In stock only' }));

      expect(navigation.push.mock.calls.map(([href]) => href)).toEqual([
        '/search/results?q=plush&tag=chiikawa%2Cpop-mart',
        '/search/results?q=plush&tag=pop-mart&price=under-20',
        '/search/results?q=plush&tag=pop-mart&stock=in',
      ]);
    });

    it('applies the drawer’s choices together', async () => {
      await renderPage({ q: 'plush' });

      fireEvent.click(screen.getByRole('button', { name: /^Filters/ }));
      const drawer = within(await screen.findByRole('dialog', { name: 'Filters' }));
      fireEvent.click(drawer.getByRole('button', { name: 'Ichiban Kuji' }));
      fireEvent.click(drawer.getByRole('button', { name: '$60 and up' }));
      expect(navigation.push).not.toHaveBeenCalled();
      fireEvent.click(drawer.getByRole('button', { name: 'Apply' }));

      expect(navigation.push).toHaveBeenCalledExactlyOnceWith(
        '/search/results?q=plush&type=kuji&price=60-up',
        { scroll: false },
      );
    });

    it('offers to clear the filters, keeping the sort, when they leave nothing', async () => {
      vi.mocked(getPublicSearchResults).mockResolvedValue({
        items: [], nextCursor: null, totalCount: 0, page: 1, pageSize: 24, tagFacets: TAG_FACETS,
      });

      await renderPage({ q: 'plush', price: '60-up', sort: 'newest' });

      expect(screen.getByText('No products match “plush” with these filters.')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Clear filters' })).toHaveAttribute('href', '/search/results?q=plush&sort=newest');
      expect(getPublicCollections).not.toHaveBeenCalled();
    });

    it('shows no controls when the search itself finds nothing, or the API has no filters', async () => {
      vi.mocked(getPublicSearchResults).mockResolvedValueOnce({ items: [], nextCursor: null, totalCount: 0, tagFacets: [] });
      await renderPage({ q: 'zzzz' });
      vi.mocked(getPublicSearchResults).mockResolvedValueOnce({ items: createResults(2), nextCursor: null, totalCount: 2 });
      await renderPage({ q: 'plush' });

      expect(screen.queryByRole('button', { name: /^Filters/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('combobox', { name: 'Sort results' })).not.toBeInTheDocument();
    });
  });
});
