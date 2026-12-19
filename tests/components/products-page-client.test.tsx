import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProductsPageClient from '@/app/(store)/products/products-page-client';
import type { IProductListPage } from '@/interfaces/product';
import { createProductCard } from '../fixtures';
import { renderWithProviders } from '../test-utils';

const navigationMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  search: '',
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/products',
  useRouter: () => ({ push: navigationMock.push, replace: navigationMock.replace }),
  useSearchParams: () => new URLSearchParams(navigationMock.search),
}));

function renderListing(page: IProductListPage, initialPageNumber?: number, initialTags: string[] = []) {
  navigationMock.search = initialPageNumber ? `page=${initialPageNumber}` : '';

  return renderWithProviders(
    <ProductsPageClient
      availableTags={[]}
      initialPage={page}
      initialPageNumber={initialPageNumber}
      initialSort="newest"
      initialTags={initialTags}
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
