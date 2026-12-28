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

vi.mock('@/components/home/storefront-email-signup', () => ({
  StorefrontEmailSignup: () => <section data-testid="email-signup" />,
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
        categoryPages={[]}
        characterAndSeriesPages={[]}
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
        categoryPages={[]}
        characterAndSeriesPages={[]}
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

  it('puts shopping first and invites signed-out visitors only after the products', () => {
    render(
      <StorefrontHome
        categoryPages={[]}
        characterAndSeriesPages={[]}
        homeData={{
          featured: createFeatured(8),
          trendingNow: [createProductCard()],
          allProductsPreview: [createProductCard()],
        }}
      />,
    );

    const kujiLink = screen.getByRole('link', { name: 'Shop Ichiban Kuji' });
    const allProductsLink = screen.getByRole('link', { name: 'Shop all products' });
    const accountLink = screen.getByRole('link', { name: 'Create Account' });
    const sections = [
      screen.getByTestId('featured-carousel'),
      kujiLink,
      allProductsLink,
      screen.getByTestId('product-section-Featured'),
      screen.getByTestId('kuji-banner'),
      screen.getByTestId('product-section-Trending Now'),
      screen.getByTestId('product-section-Explore More'),
      screen.getByRole('heading', { level: 2, name: 'Create a free account' }),
      accountLink,
    ];

    expect(kujiLink).toHaveAttribute('href', '/products?type=kuji');
    expect(allProductsLink).toHaveAttribute('href', '/products');
    expect(accountLink).toHaveAttribute('href', '/account/sign-up');
    sections.slice(1).forEach((section, index) => {
      expect(sections[index].compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });

  it('hides the account invite from signed-in customers', () => {
    authMock.status = 'customer';
    render(<StorefrontHome categoryPages={[]} characterAndSeriesPages={[]} homeData={{ featured: createFeatured(1), trendingNow: [], allProductsPreview: [] }} />);

    expect(screen.queryByRole('link', { name: 'Create Account' })).not.toBeInTheDocument();
  });

  it('keeps the invite while sign-in is still being checked, so the page does not shift', () => {
    authMock.status = 'resolving';
    render(<StorefrontHome categoryPages={[]} characterAndSeriesPages={[]} homeData={{ featured: createFeatured(1), trendingNow: [], allProductsPreview: [] }} />);

    expect(screen.getByRole('link', { name: 'Create Account' })).toBeInTheDocument();
  });

  it('shows the first six featured products in the carousel and only the rest in the Featured grid', () => {
    render(<StorefrontHome categoryPages={[]} characterAndSeriesPages={[]} homeData={{ featured: createFeatured(10), trendingNow: [], allProductsPreview: [] }} />);

    expect(screen.getByTestId('featured-carousel')).toHaveAttribute('data-ids', 'featured-1,featured-2,featured-3,featured-4,featured-5,featured-6');
    expect(screen.getByTestId('product-section-Featured')).toHaveAttribute('data-ids', 'featured-7,featured-8,featured-9,featured-10');
  });

  it('drops the Featured grid when the carousel already shows every featured product', () => {
    render(<StorefrontHome categoryPages={[]} characterAndSeriesPages={[]} homeData={{ featured: createFeatured(4), trendingNow: [], allProductsPreview: [] }} />);

    expect(screen.queryByTestId('product-section-Featured')).not.toBeInTheDocument();
  });

  it('links to each category, character and series page, and hides the sections when there are none', () => {
    const homeData = { featured: [], trendingNow: [], allProductsPreview: [] };
    const { rerender } = render(
      <StorefrontHome
        categoryPages={[{ description: null, kind: 'collection', name: 'Plush', photo: { url: '/plush.webp' }, slug: 'plush' }]}
        characterAndSeriesPages={[{ description: null, kind: 'tag', name: 'Kuromi', photo: null, productCount: 7, slug: 'kuromi' }]}
        homeData={homeData}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Shop by Category' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plush' })).toHaveAttribute('href', '/collections/plush');
    expect(screen.getByRole('heading', { level: 2, name: 'Shop by Character & Series' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kuromi' })).toHaveAttribute('href', '/collections/kuromi');
    expect(screen.getByRole('link', { name: 'View All' })).toHaveAttribute('href', '/collections');

    rerender(<StorefrontHome categoryPages={[]} characterAndSeriesPages={[]} homeData={homeData} />);
    expect(screen.queryByRole('heading', { name: /^Shop by/ })).not.toBeInTheDocument();
  });

  it.each([true, false])('shows the email sign-up only while it is open (%s)', (isEmailSignupOpen) => {
    render(
      <StorefrontHome
        categoryPages={[]}
        characterAndSeriesPages={[]}
        homeData={{ featured: createFeatured(1), trendingNow: [], allProductsPreview: [] }}
        isEmailSignupOpen={isEmailSignupOpen}
      />,
    );

    expect(screen.queryAllByTestId('email-signup')).toHaveLength(isEmailSignupOpen ? 1 : 0);
  });
});
