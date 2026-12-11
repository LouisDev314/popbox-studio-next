import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProductsPageClient from '@/app/(store)/products/products-page-client';
import type { IProductListPage } from '@/interfaces/product';
import { createProductCard } from '../fixtures';
import { renderWithProviders } from '../test-utils';

const navigationMock = vi.hoisted(() => ({
  replace: vi.fn(),
  search: '',
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/products',
  useRouter: () => ({ replace: navigationMock.replace }),
  useSearchParams: () => new URLSearchParams(navigationMock.search),
}));

function renderListing(page: IProductListPage, initialCursor?: string) {
  navigationMock.search = initialCursor ? `cursor=${initialCursor}` : '';

  return renderWithProviders(
    <ProductsPageClient
      availableTags={[]}
      initialCursor={initialCursor}
      initialPage={page}
      initialSort="newest"
      initialTags={[]}
    />,
  );
}

describe('ProductsPageClient pagination', () => {
  beforeEach(() => {
    navigationMock.replace.mockReset();
    window.sessionStorage.clear();
    window.matchMedia = vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  it('shows the total count and icon-only next and last links on the first page', () => {
    renderListing({
      items: [createProductCard()],
      nextCursor: 'page-2',
      totalCount: 45,
      lastPageCursor: 'page-3',
    });

    expect(screen.getByText('45 products')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Go to first page' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Go to previous page' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to next page' })).toHaveAttribute('href', '/products?cursor=page-2');

    const lastLink = screen.getByRole('link', { name: 'Go to last page' });
    expect(lastLink).toHaveAttribute('href', '/products?cursor=page-3');
    expect(lastLink).toHaveTextContent('');

    fireEvent.click(lastLink);
    expect(navigationMock.replace).toHaveBeenCalledWith('/products?cursor=page-3', { scroll: false });
  });

  it('shows an icon-only first link and hides last on the final page', () => {
    renderListing(
      {
        items: [createProductCard()],
        nextCursor: null,
        totalCount: 45,
        lastPageCursor: 'page-3',
      },
      'page-3',
    );

    const firstLink = screen.getByRole('link', { name: 'Go to first page' });
    expect(firstLink).toHaveAttribute('href', '/products');
    expect(firstLink).toHaveTextContent('');
    expect(screen.queryByRole('link', { name: 'Go to next page' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Go to last page' })).not.toBeInTheDocument();
  });

  it('hides the last link when the API does not report a last-page cursor', () => {
    renderListing({
      items: [createProductCard()],
      nextCursor: 'page-2',
    });

    expect(screen.getByText('1 product')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to next page' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Go to last page' })).not.toBeInTheDocument();
  });
});
