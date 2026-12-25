import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StorefrontHome } from '@/components/home/storefront-home';
import { createProductCard } from '@/tests/fixtures';

const authMock = vi.hoisted(() => ({ status: 'signedOut' }));

vi.mock('@/components/auth/customer-auth-provider', () => ({
  useCustomerAuth: () => ({ status: authMock.status }),
}));

vi.mock('@/components/home/storefront-featured-carousel-client', () => ({
  StorefrontFeaturedCarouselClient: ({ featuredProducts }: { featuredProducts: Array<{ id: string }> }) => (
    <div data-testid="featured-carousel" data-ids={featuredProducts.map((product) => product.id).join(',')} />
  ),
}));

vi.mock('@/components/home/home-product-section', () => ({
  HomeProductSection: ({ title, products }: { title: string; products: Array<{ id: string }> }) => (
    products.length > 0
      ? <section data-testid={`product-section-${title}`} data-ids={products.map((product) => product.id).join(',')} />
      : null
  ),
}));

vi.mock('@/components/home/storefront-kuji-banner', () => ({
  StorefrontKujiBanner: () => <section data-testid="kuji-banner" />,
}));

vi.mock('@/components/home/storefront-bottom-cta', () => ({
  StorefrontBottomCta: () => null,
}));

function createFeatured(count: number) {
  return Array.from({ length: count }, (_, index) => createProductCard({ id: `featured-${index + 1}`, slug: `featured-${index + 1}` }));
}

describe('StorefrontHome', () => {
  beforeEach(() => {
    authMock.status = 'signedOut';
  });

  it('renders one site-level heading when featured products replace the hero', () => {
    render(
      <StorefrontHome
        characterPages={[]}
        homeData={{
          featured: [createProductCard()],
          trendingNow: [],
          allProductsPreview: [],
        }}
      />,
    );

    expect(screen.getByRole('heading', {
      level: 1,
      name: 'PopBox Studio anime merchandise and Ichiban Kuji',
    })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('keeps the visible hero as the only heading when no featured products exist', () => {
    render(
      <StorefrontHome
        characterPages={[]}
        homeData={{
          featured: [],
          trendingNow: [],
          allProductsPreview: [],
        }}
      />,
    );

    expect(screen.getByRole('heading', {
      level: 1,
      name: 'Discover Anime Merchandise',
    })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('invites signed-out visitors in one slim line and keeps the section order', () => {
    render(
      <StorefrontHome
        characterPages={[]}
        homeData={{
          featured: createFeatured(8),
          trendingNow: [createProductCard()],
          allProductsPreview: [],
        }}
      />,
    );

    const welcomeHeading = screen.getByRole('heading', { level: 2, name: 'Create a free account' });
    const featuredSection = screen.getByTestId('product-section-Featured');
    const kujiBanner = screen.getByTestId('kuji-banner');
    const trendingSection = screen.getByTestId('product-section-Trending Now');

    expect(screen.getByRole('link', { name: 'Create Account' })).toHaveAttribute('href', '/account/sign-up');
    expect(screen.queryByText('Benefits')).not.toBeInTheDocument();
    expect(welcomeHeading.compareDocumentPosition(featuredSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(featuredSection.compareDocumentPosition(kujiBanner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(kujiBanner.compareDocumentPosition(trendingSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('hides the account invite from signed-in customers', () => {
    authMock.status = 'customer';
    render(<StorefrontHome characterPages={[]} homeData={{ featured: createFeatured(1), trendingNow: [], allProductsPreview: [] }} />);

    expect(screen.queryByRole('link', { name: 'Create Account' })).not.toBeInTheDocument();
  });

  it('keeps the invite while sign-in is still being checked, so the page does not shift', () => {
    authMock.status = 'resolving';
    render(<StorefrontHome characterPages={[]} homeData={{ featured: createFeatured(1), trendingNow: [], allProductsPreview: [] }} />);

    expect(screen.getByRole('link', { name: 'Create Account' })).toBeInTheDocument();
  });

  it('shows the first six featured products in the carousel and only the rest in the Featured grid', () => {
    render(<StorefrontHome characterPages={[]} homeData={{ featured: createFeatured(10), trendingNow: [], allProductsPreview: [] }} />);

    expect(screen.getByTestId('featured-carousel')).toHaveAttribute('data-ids', 'featured-1,featured-2,featured-3,featured-4,featured-5,featured-6');
    expect(screen.getByTestId('product-section-Featured')).toHaveAttribute('data-ids', 'featured-7,featured-8,featured-9,featured-10');
  });

  it('drops the Featured grid when the carousel already shows every featured product', () => {
    render(<StorefrontHome characterPages={[]} homeData={{ featured: createFeatured(4), trendingNow: [], allProductsPreview: [] }} />);

    expect(screen.queryByTestId('product-section-Featured')).not.toBeInTheDocument();
  });

  it('links to each character page, and hides the section when there are none', () => {
    const homeData = { featured: [], trendingNow: [], allProductsPreview: [] };
    const { rerender } = render(
      <StorefrontHome
        characterPages={[{ description: null, kind: 'tag', name: 'Kuromi', productCount: 7, slug: 'kuromi' }]}
        homeData={homeData}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Shop by Character' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kuromi' })).toHaveAttribute('href', '/collections/kuromi');

    rerender(<StorefrontHome characterPages={[]} homeData={homeData} />);
    expect(screen.queryByRole('heading', { name: 'Shop by Character' })).not.toBeInTheDocument();
  });
});
