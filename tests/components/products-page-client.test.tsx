import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProductsPageClient from '@/app/(store)/products/products-page-client';
import type { IProductListPage } from '@/interfaces/product';
import { createProductCard } from '../fixtures';
import { renderWithProviders } from '../test-utils';

const navigationMock = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
  search: '',
}));

vi.stubGlobal('ResizeObserver', class {
  observe = vi.fn();
  disconnect = vi.fn();
});

vi.mock('next/navigation', () => ({
  usePathname: () => '/products',
  useRouter: () => navigationMock,
  useSearchParams: () => new URLSearchParams(navigationMock.search),
}));

const NO_FILTERS = { inStock: false, tags: [] };
const BREADCRUMBS = [{ name: 'Home', path: '/' }, { name: 'Products', path: '/products' }];

function renderListing(page: IProductListPage, initialPageNumber?: number, initialTags: string[] = []) {
  navigationMock.search = initialPageNumber ? `page=${initialPageNumber}` : '';

  return renderWithProviders(
    <ProductsPageClient
      availableTags={[]}
      breadcrumbs={BREADCRUMBS}
      initialPage={page}
      initialPageNumber={initialPageNumber}
      initialSort="newest"
      filterOptions={null}
      filters={{ ...NO_FILTERS, tags: initialTags }}
    />,
  );
}

function createListPage(overrides: Partial<IProductListPage> = {}): IProductListPage {
  return {
    items: [createProductCard()],
    nextCursor: null,
    totalCount: 200,
    pageSize: 20,
    lastPageCursor: null,
    ...overrides,
  };
}

describe('ProductsPageClient pagination', () => {
  beforeEach(() => {
    navigationMock.push.mockReset();
    navigationMock.replace.mockReset();
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  it('shows no filters on a page that filters can’t narrow', () => {
    renderWithProviders(
      <ProductsPageClient
        availableTags={[]}
        breadcrumbs={BREADCRUMBS}
        hasTagFilter={false}
        headingTitle="Kuromi"
        initialPage={createListPage()}
        initialSort="newest"
        filterOptions={null}
        filters={NO_FILTERS}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Kuromi' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Filters/ })).not.toBeInTheDocument();
  });

  it('numbers the first block of pages and pins the last page', () => {
    renderListing(createListPage());

    expect(screen.getByRole('link', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Page 5' })).toHaveAttribute('href', '/products?page=5');
    expect(screen.queryByRole('link', { name: 'Page 6' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Page 10' })).toHaveAttribute('href', '/products?page=10');
    expect(screen.getByLabelText('Go to previous page')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('link', { name: 'Go to next page' })).toHaveAttribute('href', '/products?page=2');
  });

  it('shows the next block with the first page pinned past page five', () => {
    renderListing(createListPage(), 7);

    expect(screen.getByRole('link', { name: 'Page 1' })).toHaveAttribute('href', '/products');
    expect(screen.getByRole('link', { name: 'Page 7' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Page 6' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to page 5' })).toHaveTextContent('…');
    expect(screen.queryByRole('link', { name: 'Page 2' })).not.toBeInTheDocument();
  });

  it('pushes the selected page onto history', () => {
    renderListing(createListPage(), 2);

    fireEvent.click(screen.getByRole('link', { name: 'Page 3' }));
    expect(navigationMock.push).toHaveBeenCalledWith('/products?page=3');

    fireEvent.click(screen.getByRole('link', { name: 'Go to previous page' }));
    expect(navigationMock.push).toHaveBeenLastCalledWith('/products');
  });

  it('disables next on the last page', () => {
    renderListing(createListPage(), 10);

    expect(screen.getByLabelText('Go to next page')).toHaveAttribute('aria-disabled', 'true');
  });

  it('shows the product count only while filters are applied', () => {
    const { unmount } = renderListing(createListPage());

    expect(screen.queryByText('200 products')).not.toBeInTheDocument();
    unmount();

    renderListing(createListPage({ totalCount: 7 }), undefined, ['one-piece']);

    expect(screen.getByText('7 products')).toBeInTheDocument();
  });

  it('hides pagination when everything fits on one page', () => {
    renderListing(createListPage({ totalCount: 12 }));

    expect(screen.queryByRole('navigation', { name: 'pagination' })).not.toBeInTheDocument();
  });
});

describe('ProductsPageClient filters', () => {
  beforeEach(() => {
    // jsdom has no PointerEvent; the checkbox primitive dispatches one on click.
    if (!('PointerEvent' in window)) {
      Object.defineProperty(window, 'PointerEvent', { configurable: true, value: MouseEvent });
    }
    navigationMock.push.mockReset();
    navigationMock.replace.mockReset();
    navigationMock.search = '';
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  const tags = [
    { id: 'tag-1', name: 'Sanrio', slug: 'sanrio', tagType: 'brand' },
    { id: 'tag-2', name: 'Chiikawa', slug: 'chiikawa', tagType: 'series' },
  ];

  it('lists filter options without product counts', () => {
    renderWithProviders(
      <ProductsPageClient availableTags={tags} breadcrumbs={BREADCRUMBS} initialPage={createListPage()} initialSort="newest" filterOptions={null} filters={NO_FILTERS} />,
    );

    expect(screen.getAllByText('Sanrio')[0].closest('label')).toHaveTextContent(/^Sanrio$/);
    expect(screen.getAllByText('Chiikawa')[0].closest('label')).toHaveTextContent(/^Chiikawa$/);
  });

  it('pushes filter changes onto history so Back returns to the previous filters', () => {
    renderWithProviders(
      <ProductsPageClient availableTags={tags} breadcrumbs={BREADCRUMBS} initialPage={createListPage()} initialSort="newest" filterOptions={null} filters={NO_FILTERS} />,
    );

    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Sanrio' })[0]);

    expect(navigationMock.push).toHaveBeenCalledWith('/products?tag=sanrio', { scroll: false });
    expect(navigationMock.replace).not.toHaveBeenCalled();
  });

  it('keeps the results in view beside a long filter list', () => {
    const { container } = renderWithProviders(
      <ProductsPageClient availableTags={tags} breadcrumbs={BREADCRUMBS} initialPage={createListPage()} initialSort="newest" filterOptions={null} filters={NO_FILTERS} />,
    );
    const results = container.querySelector('section[aria-busy]')?.parentElement as HTMLElement;
    const setResultsHeight = (height: number) => {
      Object.defineProperty(results, 'offsetHeight', { configurable: true, value: height });
      fireEvent(window, new Event('resize'));
    };
    expect(results).toHaveClass('lg:sticky');

    // Short results stop below the header.
    setResultsHeight(320);
    expect(results.style.top).toBe('128px');

    // Results taller than the screen scroll to their last row first.
    setResultsHeight(window.innerHeight + 500);
    expect(results.style.top).toBe('-524px');
  });

  const options = { types: ['standard' as const], minPriceCents: 1399, maxPriceCents: 18800, hasInStock: true, hasSoldOut: true };

  it('adds price and stock to the address and keeps the sort', () => {
    navigationMock.search = 'sort=trending&page=3';
    renderWithProviders(
      <ProductsPageClient availableTags={tags} breadcrumbs={BREADCRUMBS} filterOptions={options} filters={{ ...NO_FILTERS, price: '20-40' }} initialPage={createListPage()} initialSort="trending" />,
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'In stock only' }));
    expect(navigationMock.push).toHaveBeenLastCalledWith('/products?sort=trending&price=20-40&stock=in', { scroll: false });

    fireEvent.click(screen.getByRole('button', { name: 'Any price' }));
    expect(navigationMock.push).toHaveBeenLastCalledWith('/products?sort=trending', { scroll: false });
  });

  it('leaves out filters that would change nothing', () => {
    renderWithProviders(
      <ProductsPageClient
        availableTags={tags}
        breadcrumbs={BREADCRUMBS}
        filterOptions={{ ...options, minPriceCents: 2000, maxPriceCents: 2500, hasSoldOut: false }}
        filters={NO_FILTERS}
        initialPage={createListPage()}
        initialSort="featured"
      />,
    );

    expect(screen.getByRole('checkbox', { name: 'Sanrio' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Product type filters' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Price filters' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'In stock only' })).not.toBeInTheDocument();
  });

  it('offers Clear filters when filters leave nothing to show', () => {
    navigationMock.search = 'tag=sanrio';
    renderWithProviders(
      <ProductsPageClient
        availableTags={tags}
        breadcrumbs={BREADCRUMBS}
        initialPage={createListPage({ items: [], totalCount: 0 })}
        initialSort="newest"
        filterOptions={null}
        filters={{ ...NO_FILTERS, tags: ['sanrio'] }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(navigationMock.push).toHaveBeenCalledWith('/products', { scroll: false });
  });

  it('does not offer Clear filters on an empty listing without filters', () => {
    renderWithProviders(
      <ProductsPageClient availableTags={tags} breadcrumbs={BREADCRUMBS} initialPage={createListPage({ items: [], totalCount: 0 })} initialSort="newest" filterOptions={null} filters={NO_FILTERS} />,
    );

    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
  });

  it('loads the products again after a failed load', async () => {
    renderWithProviders(<ProductsPageClient availableTags={[]} breadcrumbs={BREADCRUMBS} initialPage={null} initialSort="newest" filterOptions={null} filters={NO_FILTERS} />);

    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(navigationMock.refresh).toHaveBeenCalledOnce();
  });

  it('moves keyboard focus into the Filters drawer', async () => {
    const user = userEvent.setup();
    renderListing(createListPage());

    await user.click(screen.getByRole('button', { name: /^Filters/ }));
    const drawer = await screen.findByRole('dialog', { name: 'Filters' });
    await waitFor(() => expect(drawer).toContainElement(document.activeElement as HTMLElement));
  });
});
