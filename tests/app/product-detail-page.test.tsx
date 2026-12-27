import type { ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProductDetailPage, { generateMetadata } from '@/app/(store)/products/[slug]/page';
import ProductDetailLayout from '@/app/(store)/products/[slug]/layout';
import {
  getPublicEmailAlertsEnabled,
  getPublicProductBySlug,
  getPublicProductRecommendations,
  getPublicShippingSettings,
  isPublicApiNotFoundError,
} from '@/lib/api/public-storefront';
import { getPublicTagPageGroups } from '@/lib/api/public-collection-pages';
import type { IProduct } from '@/interfaces/product';

const PRODUCT_ID = '11111111-1111-4111-8111-111111111111';
const PRODUCT_DESCRIPTION = 'Premium collectible figure, height < 15 cm';
const navigationMocks = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

vi.mock('next/navigation', () => ({
  notFound: navigationMocks.notFound,
}));

vi.mock('@/lib/api/public-storefront', () => ({
  getPublicEmailAlertsEnabled: vi.fn(async () => false),
  getPublicProductBySlug: vi.fn(async (): Promise<IProduct> => ({
    id: PRODUCT_ID,
    name: 'Ichiban Figure',
    slug: 'ichiban-figure',
    description: PRODUCT_DESCRIPTION,
    productType: 'standard',
    status: 'active',
    priceCents: 4999,
    minPriceCents: 4999,
    maxPriceCents: 4999,
    hasPriceRange: false,
    isSoldOut: false,
    defaultVariantId: 'variant-default',
    hasVariantChoices: false,
    currency: 'CAD',
    sku: 'PB-001',
    collections: [
      { id: 'collection-1', name: 'Featured', slug: 'featured' },
      { id: 'collection-2', name: 'Ichiban Kuji', slug: 'ichiban-kuji' },
    ],
    images: [
      {
        id: 'image-1',
        storageKey: `products/${PRODUCT_ID}/figure.jpg`,
        altText: 'Ichiban Figure',
        sortOrder: 2,
        url: 'https://example.com/products/figure.jpg',
      },
      {
        id: 'image-2',
        storageKey: `products/${PRODUCT_ID}/front.jpg`,
        altText: 'Ichiban Figure front',
        sortOrder: 0,
        url: 'https://example.com/products/front.jpg',
      },
    ],
    inventory: {
      onHand: 10,
      reserved: 0,
      available: 10,
      lowStockThreshold: 2,
    },
    tags: [],
    kujiPrizes: [],
    variants: [
      {
        id: 'variant-default',
        name: 'Default',
        priceCents: 4999,
        sortOrder: 0,
        isAvailable: true,
      },
    ],
    priceRange: { minCents: 4999, maxCents: 4999, isRange: false },
    createdAt: '2026-04-01T10:00:00.000Z',
    updatedAt: '2026-04-01T10:00:00.000Z',
  })),
  getPublicShippingSettings: vi.fn(async () => ({
    currency: 'CAD',
    flatShippingCents: 1200,
    calgaryFreeShippingThresholdCents: 7500,
    albertaFreeShippingThresholdCents: 8500,
    freeShippingThresholdCents: 10000,
  })),
  getPublicProductRecommendations: vi.fn(async () => ({ items: [], meta: { count: 0, limit: 4 } })),
  isPublicApiNotFoundError: vi.fn(() => false),
}));

vi.mock('@/lib/api/public-collection-pages', () => ({
  getPublicTagPageGroups: vi.fn(async () => ({ brands: [], characters: [], series: [] })),
}));

vi.mock('@/components/product/product-gallery', () => ({
  ProductGallery: () => <div data-testid="product-gallery" />,
}));

// Live stock has its own tests in live-product.test.tsx.
vi.mock('@/hooks/use-live-product', () => ({ useLiveProduct: (product: IProduct) => product }));

vi.mock('@/components/product/product-actions', () => ({
  ProductActions: (props: { assurance?: ReactNode; soldOutAlert?: ReactNode }) => (
    <div data-testid="product-actions">
      {props.assurance}
      <div data-testid="sold-out-alert">{props.soldOutAlert}</div>
    </div>
  ),
}));

vi.mock('@/components/product/back-in-stock-alert', () => ({
  BackInStockAlert: (props: { productId: string }) => <p>Alert for {props.productId}</p>,
}));

vi.mock('@/components/product/product-inventory-status', () => ({
  ProductInventoryStatus: () => <div data-testid="product-inventory-status" />,
}));

vi.mock('@/components/product/product-recommendations', () => ({
  ProductRecommendations: () => <div data-testid="product-recommendations" />,
  ProductRecommendationsFallback: () => <div data-testid="product-recommendations-fallback" />,
}));

describe('ProductDetailPage', () => {
  beforeEach(() => {
    vi.mocked(getPublicProductRecommendations).mockClear();
    vi.mocked(getPublicShippingSettings).mockClear();
    navigationMocks.notFound.mockClear();
    vi.mocked(isPublicApiNotFoundError).mockReset();
    vi.mocked(isPublicApiNotFoundError).mockReturnValue(false);
  });

  it('starts recommendations while shipping is pending after the product is validated', async () => {
    let resolveShipping: (settings: Awaited<ReturnType<typeof getPublicShippingSettings>>) => void = () => undefined;
    const shippingPromise = new Promise<Awaited<ReturnType<typeof getPublicShippingSettings>>>((resolve) => {
      resolveShipping = resolve;
    });
    vi.mocked(getPublicShippingSettings).mockReturnValueOnce(shippingPromise);

    const page = ProductDetailPage({ params: Promise.resolve({ slug: 'ichiban-figure' }) });
    await Promise.resolve();
    await Promise.resolve();

    expect(getPublicProductRecommendations).toHaveBeenCalledWith('ichiban-figure');
    expect(getPublicShippingSettings).toHaveBeenCalledOnce();
    resolveShipping({ currency: 'CAD', flatShippingCents: 1200, calgaryFreeShippingThresholdCents: 7500, albertaFreeShippingThresholdCents: 8500, freeShippingThresholdCents: 10000 });
    await expect(page).resolves.toBeDefined();
  });

  it('does not request shipping or recommendations for an unavailable product', async () => {
    vi.mocked(getPublicProductBySlug).mockRejectedValueOnce(new Error('Unavailable'));

    render(await ProductDetailPage({ params: Promise.resolve({ slug: 'missing' }) }));

    expect(getPublicShippingSettings).not.toHaveBeenCalled();
    expect(getPublicProductRecommendations).not.toHaveBeenCalled();
  });

  it.each(['standard', 'kuji'] as const)('puts authenticity, shipping time and free shipping with Add to Cart on a %s product', async (productType) => {
    const product = await getPublicProductBySlug('ichiban-figure');
    vi.mocked(getPublicProductBySlug).mockResolvedValueOnce({ ...product, productType });

    render(await ProductDetailPage({ params: Promise.resolve({ slug: 'ichiban-figure' }) }));

    const actions = within(screen.getByTestId('product-actions'));
    expect(actions.getByText('Will be shipped within 3–7 business days')).toBeInTheDocument();
    expect(actions.getByText('Free shipping from $75 in Calgary, $85 in Alberta and $100 across Canada')).toBeInTheDocument();
    expect(actions.getByText('Authentic merchandise')).toBeInTheDocument();
  });

  it.each(['standard', 'kuji'] as const)('has a back-in-stock alert ready for a %s product only while sign-up is open', async (productType) => {
    const product = await getPublicProductBySlug('ichiban-figure');
    vi.mocked(getPublicProductBySlug).mockResolvedValue({ ...product, productType });
    const renderPage = async () => render(await ProductDetailPage({ params: Promise.resolve({ slug: 'ichiban-figure' }) }));

    const { unmount } = await renderPage();
    expect(screen.getByTestId('sold-out-alert')).toBeEmptyDOMElement();
    unmount();

    vi.mocked(getPublicEmailAlertsEnabled).mockResolvedValueOnce(true);
    await renderPage();
    expect(screen.getByText(`Alert for ${PRODUCT_ID}`)).toBeInTheDocument();
    vi.mocked(getPublicProductBySlug).mockResolvedValue(product);
  });

  it('links to the character and brand pages the product is on', async () => {
    const product = await getPublicProductBySlug('ichiban-figure');
    vi.mocked(getPublicProductBySlug).mockResolvedValueOnce({
      ...product,
      tags: [
        { id: 'tag-1', name: 'Kuromi', slug: 'kuromi', tagType: 'character' },
        { id: 'tag-2', name: 'Naruto', slug: 'naruto', tagType: 'series' },
      ],
    });
    vi.mocked(getPublicTagPageGroups).mockResolvedValueOnce({
      brands: [{ description: null, kind: 'tag', name: 'SEGA', productCount: 3, slug: 'sega' }],
      characters: [{ description: null, kind: 'tag', name: 'Kuromi', productCount: 7, slug: 'kuromi' }],
      series: [],
    });

    render(await ProductDetailPage({ params: Promise.resolve({ slug: 'ichiban-figure' }) }));

    const links = within(screen.getByRole('navigation', { name: 'Shop more' })).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/collections/kuromi']);
  });

  it('still shows the product when the tag pages can’t be loaded', async () => {
    vi.mocked(getPublicTagPageGroups).mockRejectedValueOnce(new Error('Unavailable'));

    render(await ProductDetailPage({ params: Promise.resolve({ slug: 'ichiban-figure' }) }));

    expect(screen.getByRole('heading', { level: 1, name: 'Ichiban Figure' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Shop more' })).not.toBeInTheDocument();
  });

  it('handles an early recommendation failure without failing product rendering', async () => {
    vi.mocked(getPublicProductRecommendations).mockRejectedValueOnce(new Error('Recommendations unavailable'));

    render(await ProductDetailPage({ params: Promise.resolve({ slug: 'ichiban-figure' }) }));

    expect(screen.getByTestId('product-gallery')).toBeInTheDocument();
  });

  it('terminates metadata resolution for missing products before the page can stream', async () => {
    vi.mocked(getPublicProductBySlug).mockRejectedValueOnce(new Error('Product not found'));
    vi.mocked(isPublicApiNotFoundError).mockReturnValueOnce(true);

    await expect(generateMetadata({
      params: Promise.resolve({ slug: 'missing-product' }),
    })).rejects.toThrow('NEXT_NOT_FOUND');

    expect(navigationMocks.notFound).toHaveBeenCalledOnce();
  });

  it('starts loading shipping before the product arrives', async () => {
    vi.mocked(getPublicProductBySlug).mockReturnValueOnce(new Promise(() => undefined));

    void ProductDetailLayout({ children: null, params: Promise.resolve({ slug: 'ichiban-figure' }) });

    await vi.waitFor(() => expect(getPublicShippingSettings).toHaveBeenCalledOnce());
  });

  it.each(['shipping', 'product'])('keeps the page when %s fails to load, so it can show its own message', async (request) => {
    const load = request === 'shipping' ? getPublicShippingSettings : getPublicProductBySlug;
    vi.mocked(load).mockRejectedValueOnce(new Error('Unavailable'));

    await expect(ProductDetailLayout({
      children: 'Product content', params: Promise.resolve({ slug: 'ichiban-figure' }),
    })).resolves.toBe('Product content');
  });

  it('terminates the detail layout before its loading boundary for missing products', async () => {
    vi.mocked(getPublicProductBySlug).mockRejectedValueOnce(new Error('Product not found'));
    vi.mocked(isPublicApiNotFoundError).mockReturnValueOnce(true);

    await expect(ProductDetailLayout({
      children: <div>Product content</div>,
      params: Promise.resolve({ slug: 'missing-product' }),
    })).rejects.toThrow('NEXT_NOT_FOUND');

    expect(navigationMocks.notFound).toHaveBeenCalledOnce();
  });

  it('uses the primary product image for both Open Graph and Twitter metadata', async () => {
    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: 'ichiban-figure' }),
    });

    expect(metadata.openGraph?.images).toEqual([
      {
        alt: 'Ichiban Figure front',
        url: `http://localhost:3001/media/product-images/products/${PRODUCT_ID}/front.jpg`,
      },
    ]);
    expect(metadata.twitter?.images).toEqual(metadata.openGraph?.images);
  });

  it('falls back to the static social image when the product has no valid image', async () => {
    const product = await getPublicProductBySlug('image-pending');
    vi.mocked(getPublicProductBySlug).mockResolvedValueOnce({
      ...product,
      images: [],
    });

    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: 'image-pending' }),
    });

    expect(metadata.openGraph?.images).toEqual([
      {
        alt: 'PopBox Studio',
        height: 630,
        url: '/opengraph-image.png',
        width: 1200,
      },
    ]);
    expect(metadata.twitter?.images).toEqual(metadata.openGraph?.images);
  });

  it('renders all product collections as collection links', async () => {
    render(
      await ProductDetailPage({
        params: Promise.resolve({ slug: 'ichiban-figure' }),
      }),
    );

    expect(screen.getByRole('link', { name: 'Featured' })).toHaveAttribute('href', '/collections/featured');
    expect(screen.getByRole('link', { name: 'Ichiban Kuji' })).toHaveAttribute('href', '/collections/ichiban-kuji');
  });

  it('shows where the product sits in the store and keeps its details in the page while closed', async () => {
    render(await ProductDetailPage({ params: Promise.resolve({ slug: 'ichiban-figure' }) }));

    const breadcrumb = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    expect(breadcrumb.getByRole('link', { name: 'Products' })).toHaveAttribute('href', '/products');
    expect(breadcrumb.getByText('Ichiban Figure')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Product Details' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText(PRODUCT_DESCRIPTION)).toBeInTheDocument();
  });

  it('renders Product JSON-LD with escaped text, real store fields, and sorted images', async () => {
    const { container } = render(
      await ProductDetailPage({
        params: Promise.resolve({ slug: 'ichiban-figure' }),
      }),
    );

    const jsonLdScript = container.querySelector('script[type="application/ld+json"]');

    expect(jsonLdScript).not.toBeNull();

    const scriptText = jsonLdScript?.textContent ?? '[]';
    expect(scriptText).not.toContain('<');

    const jsonLd = JSON.parse(scriptText) as Record<string, unknown>[];
    const productJsonLd = jsonLd.find((entry) => entry['@type'] === 'Product') ?? {};
    const breadcrumbJsonLd = jsonLd.find((entry) => entry['@type'] === 'BreadcrumbList') ?? {};
    const offers = productJsonLd.offers as Record<string, unknown>;
    const seller = offers.seller as Record<string, unknown>;
    const shippingDetails = offers.shippingDetails as Record<string, unknown>;

    expect(productJsonLd['@type']).toBe('Product');
    expect(productJsonLd.description).toBe(PRODUCT_DESCRIPTION);
    expect(productJsonLd.image).toEqual([
      `http://localhost:3001/media/product-images/products/${PRODUCT_ID}/front.jpg`,
      `http://localhost:3001/media/product-images/products/${PRODUCT_ID}/figure.jpg`,
    ]);
    expect(seller).toEqual({
      '@type': 'Organization',
      name: 'PopBox Studio',
    });
    expect(shippingDetails).toMatchObject({
      '@type': 'OfferShippingDetails',
      shippingDestination: {
        '@type': 'DefinedRegion',
        addressCountry: 'CA',
      },
    });
    expect(breadcrumbJsonLd).toMatchObject({
      '@type': 'BreadcrumbList',
    });
    expect(productJsonLd).not.toHaveProperty('brand');
    expect(productJsonLd).not.toHaveProperty('review');
    expect(productJsonLd).not.toHaveProperty('aggregateRating');
    expect(productJsonLd).not.toHaveProperty('gtin');
  });

  it('retains breadcrumbs but omits Product JSON-LD when no valid image exists', async () => {
    vi.mocked(getPublicProductBySlug).mockResolvedValueOnce({
      id: 'product-without-image',
      name: 'Image Pending',
      slug: 'image-pending',
      description: null,
      productType: 'standard',
      status: 'active',
      priceCents: 2500,
      minPriceCents: 2500,
      maxPriceCents: 2500,
      hasPriceRange: false,
      isSoldOut: false,
      defaultVariantId: 'variant-default',
      hasVariantChoices: false,
      currency: 'CAD',
      sku: null,
      collections: [],
      images: [],
      inventory: {
        onHand: 1,
        reserved: 0,
        available: 1,
        lowStockThreshold: 0,
      },
      tags: [],
      kujiPrizes: [],
      variants: [{
        id: 'variant-default',
        name: 'Default',
        priceCents: 2500,
        sortOrder: 0,
        isAvailable: true,
      }],
      priceRange: { minCents: 2500, maxCents: 2500, isRange: false },
      createdAt: '2026-04-01T10:00:00.000Z',
      updatedAt: '2026-04-01T10:00:00.000Z',
    });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const { container } = render(
      await ProductDetailPage({
        params: Promise.resolve({ slug: 'image-pending' }),
      }),
    );
    const jsonLdScript = container.querySelector('script[type="application/ld+json"]');
    const jsonLd = JSON.parse(jsonLdScript?.textContent ?? '[]') as Record<string, unknown>[];

    expect(jsonLd.map((entry) => entry['@type'])).toEqual(['BreadcrumbList']);
    expect(warning).toHaveBeenCalledWith(
      '[seo] Product structured data omitted because no valid image is available.',
      { productId: 'product-without-image', slug: 'image-pending' },
    );

    warning.mockRestore();
  });
});
