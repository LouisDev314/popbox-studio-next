import { describe, expect, it } from 'vitest';
import type { IKujiPrize, IProduct } from '@/interfaces/product';
import {
  buildBreadcrumbListJsonLd,
  buildListingPageTitle,
  buildOrganizationJsonLd,
  buildProductItemListJsonLd,
  buildProductJsonLd,
  buildProductMetaDescription,
  buildProductPageTitle,
  buildWebsiteJsonLd,
  getCollectionListingSeoState,
  getCollectionPageTitle,
  getProductsListingSeoState,
} from '@/lib/seo';
import { createProductCard } from '@/tests/fixtures';

const PRODUCT_ID = '11111111-1111-4111-8111-111111111111';

function createProduct(overrides: Partial<IProduct> = {}): IProduct {
  return {
    id: PRODUCT_ID,
    name: 'Ichiban Figure',
    slug: 'ichiban-figure',
    description: 'Premium collectible figure',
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
    ],
    images: [
      {
        id: 'image-1',
        storageKey: `products/${PRODUCT_ID}/figure.jpg`,
        altText: 'Ichiban Figure',
        sortOrder: 1,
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
    createdAt: '2026-04-01T10:00:00.000Z',
    updatedAt: '2026-04-02T10:00:00.000Z',
    ...overrides,
  } as IProduct;
}

function createPrize(name: string, overrides: Partial<IKujiPrize> = {}): IKujiPrize {
  return {
    id: name,
    prizeCode: 'A',
    prizeTier: 'A',
    name,
    description: null,
    imageUrl: null,
    initialQuantity: 2,
    remainingQuantity: 1,
    sortOrder: 0,
    ...overrides,
  };
}

describe('page titles', () => {
  it('drops the store name when a product name would push it past 60 characters', () => {
    expect(buildProductPageTitle('Digimon Agumon Plush')).toBe('Digimon Agumon Plush | PopBox Studio');
    expect(buildProductPageTitle('Honkai Star Rail Acheron White Hair Version Plush'))
      .toBe('Honkai Star Rail Acheron White Hair Version Plush');
  });

  it.each([
    [{ name: 'Sanrio', slug: 'sanrio' }, 'Sanrio Merch in Canada'],
    [{ name: 'Plush', slug: 'plush' }, 'Anime Plush in Canada'],
    [{ name: 'Blind Boxes', slug: 'blind-boxes' }, 'Blind Boxes'],
  ])('names the collection page for %o', (collection, title) => {
    expect(getCollectionPageTitle(collection)).toBe(title);
  });

  it('numbers page 2 and later', () => {
    expect(buildListingPageTitle('All Anime Merch', undefined)).toBe('All Anime Merch');
    expect(buildListingPageTitle('All Anime Merch', 3)).toBe('All Anime Merch, Page 3');
  });
});

describe('buildProductMetaDescription', () => {
  it('names only prizes that can still be won', () => {
    expect(buildProductMetaDescription(createProduct({
      productType: 'kuji',
      priceCents: 2500,
      kujiPrizes: [
        createPrize('Last One Khaslana Plush', { prizeTier: 'LO', sortOrder: 9 }),
        createPrize('Mydei Plush', { sortOrder: 2 }),
        createPrize('Cyrene Plush', { sortOrder: 0 }),
        createPrize('Phainon Plush', { sortOrder: 1, remainingQuantity: 0 }),
      ],
    }))).toBe('Prizes include Cyrene Plush and Mydei Plush. Every ticket wins. $25.00 per ticket. Ships across Canada.');
  });

  it('lists fewer prizes when three long names do not fit', () => {
    const longName = 'Cardcaptor Sakura Aromatherapy Diffuser Display Stand';
    const description = buildProductMetaDescription(createProduct({
      productType: 'kuji',
      kujiPrizes: [0, 1, 2].map((sortOrder) => createPrize(`${longName} ${sortOrder}`, { id: String(sortOrder), sortOrder })),
    }));

    expect(description.length).toBeLessThanOrEqual(160);
    expect(description).toContain(`Prizes include ${longName} 0. Every ticket wins.`);
  });

  it('keeps whole sentences and adds the price', () => {
    const opening = 'Bring home the Kuji Haikyu!! Karasuno pillow, a soft and huggable anime plush.';

    expect(buildProductMetaDescription(createProduct({
      description: `${opening} This second sentence is far too long to fit beside the price and the shipping note in one search result.`,
      hasPriceRange: true,
      minPriceCents: 1299,
    }))).toBe(`${opening} From $12.99. Ships across Canada.`);
  });

  it('shortens one very long sentence to whole words', () => {
    const description = buildProductMetaDescription(createProduct({ description: 'soft plush keychain '.repeat(20) }));

    expect(description.length).toBeLessThanOrEqual(160);
    expect(description).toMatch(/\.\.\. \$49\.99\. Ships across Canada\.$/);
  });

  it('gives no price for a sold-out product', () => {
    expect(buildProductMetaDescription(createProduct({ isSoldOut: true }))).toBe('Premium collectible figure');
  });
});

describe('store facts', () => {
  it('gives search engines the short name, city and return policy', () => {
    expect(buildWebsiteJsonLd()).toMatchObject({ name: 'PopBox Studio', alternateName: 'PopBox' });
    expect(buildOrganizationJsonLd()).toMatchObject({
      '@type': 'OnlineStore',
      alternateName: 'PopBox',
      address: { addressLocality: 'Calgary', addressRegion: 'AB', addressCountry: 'CA' },
      hasMerchantReturnPolicy: { returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted' },
    });
  });
});

describe('getProductsListingSeoState', () => {
  it('gives page 2 and later their own address', () => {
    expect(getProductsListingSeoState({ page: '2', type: 'kuji' })).toMatchObject({
      canonicalPath: '/products?type=kuji&page=2', page: 2, shouldIndex: true,
    });
    expect(getProductsListingSeoState({ page: '3' })).toMatchObject({ canonicalPath: '/products?page=3', shouldIndex: true });
  });

  it.each([{ page: '1' }, { page: 'abc' }, { page: '2', tag: 'sega' }])('keeps %o out of search results', (searchParams) => {
    expect(getProductsListingSeoState(searchParams)).toMatchObject({ canonicalPath: '/products', shouldIndex: false });
  });

  it('keeps the kuji landing page indexable', () => {
    expect(getProductsListingSeoState({
      type: 'kuji',
    })).toEqual({
      canonicalPath: '/products?type=kuji',
      collection: undefined,
      shouldIndex: true,
      type: 'kuji',
    });
  });

  it('canonicalizes collection query pages to the collection route and noindexes them', () => {
    expect(getProductsListingSeoState({
      collection: 'featured',
      type: 'kuji',
    })).toEqual({
      canonicalPath: '/collections/featured',
      collection: 'featured',
      shouldIndex: false,
      type: 'kuji',
    });
  });

  it('keeps extra sort parameters out of indexable catalog landing pages', () => {
    expect(getProductsListingSeoState({
      sort: 'trending',
      type: 'standard',
    })).toEqual({
      canonicalPath: '/products?type=standard',
      collection: undefined,
      shouldIndex: false,
      type: 'standard',
    });
  });

  it('treats featured sort on the products route as a non-canonical duplicate', () => {
    expect(getProductsListingSeoState({
      sort: 'featured',
    })).toEqual({
      canonicalPath: '/products',
      collection: undefined,
      shouldIndex: false,
      type: undefined,
    });
  });

  it('treats unknown query params as non-indexable duplicates', () => {
    expect(getProductsListingSeoState({
      ref: 'campaign',
    })).toEqual({
      canonicalPath: '/products',
      collection: undefined,
      shouldIndex: false,
      type: undefined,
    });
  });
});

describe('getCollectionListingSeoState', () => {
  it('gives page 2 and later their own address', () => {
    expect(getCollectionListingSeoState('sanrio', { page: '2' })).toMatchObject({
      canonicalPath: '/collections/sanrio?page=2', page: 2, shouldIndex: true,
    });
    expect(getCollectionListingSeoState('sanrio', { page: '2', sort: 'newest' })).toMatchObject({
      canonicalPath: '/collections/sanrio', shouldIndex: false,
    });
  });

  it('keeps the base collection page indexable', () => {
    expect(getCollectionListingSeoState('featured', {})).toEqual({
      canonicalPath: '/collections/featured',
      shouldIndex: true,
      type: undefined,
    });
  });

  it('noindexes filtered collection pages', () => {
    expect(getCollectionListingSeoState('featured', {
      tag: 'one-piece',
      type: 'kuji',
    })).toEqual({
      canonicalPath: '/collections/featured',
      shouldIndex: false,
      type: 'kuji',
    });
  });

  it('treats featured sort on a collection route as a non-canonical duplicate', () => {
    expect(getCollectionListingSeoState('featured', {
      sort: 'featured',
    })).toEqual({
      canonicalPath: '/collections/featured',
      shouldIndex: false,
      type: undefined,
    });
  });
});

describe('JSON-LD helpers', () => {
  it('builds Product JSON-LD from real product fields without fake review or brand data', () => {
    const jsonLd = buildProductJsonLd(createProduct(), {
      canonicalPath: '/products/ichiban-figure',
      shippingSettings: {
        currency: 'CAD',
        flatShippingCents: 1200,
        calgaryFreeShippingThresholdCents: 7500,
        albertaFreeShippingThresholdCents: 8500,
        freeShippingThresholdCents: 10000,
      },
    });

    expect(jsonLd).not.toBeNull();
    if (!jsonLd) throw new Error('Expected Product JSON-LD.');

    const offers = jsonLd.offers as Record<string, unknown>;
    const seller = offers.seller as Record<string, unknown>;
    const shippingDetails = offers.shippingDetails as Record<string, unknown>;

    expect(jsonLd).toMatchObject({
      '@type': 'Product',
      name: 'Ichiban Figure',
      sku: 'PB-001',
      url: 'http://localhost:3001/products/ichiban-figure',
      image: [
        `http://localhost:3001/media/product-images/products/${PRODUCT_ID}/front.jpg`,
        `http://localhost:3001/media/product-images/products/${PRODUCT_ID}/figure.jpg`,
      ],
    });
    expect(offers).toMatchObject({
      '@type': 'Offer',
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      price: '49.99',
      priceCurrency: 'CAD',
      url: 'http://localhost:3001/products/ichiban-figure',
    });
    expect(seller).toEqual({
      '@type': 'Organization',
      name: 'PopBox Studio',
    });
    expect(shippingDetails).toMatchObject({
      '@type': 'OfferShippingDetails',
      shippingRate: {
        '@type': 'MonetaryAmount',
        currency: 'CAD',
        value: '12.00',
      },
      deliveryTime: {
        '@type': 'ShippingDeliveryTime',
        handlingTime: { minValue: 3, maxValue: 7, unitCode: 'DAY' },
      },
    });
    // We never promise when an order arrives.
    expect(shippingDetails).not.toHaveProperty('deliveryTime.transitTime');
    expect(offers.hasMerchantReturnPolicy).toEqual({
      '@type': 'MerchantReturnPolicy',
      applicableCountry: 'CA',
      returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
    });
    expect(jsonLd).not.toHaveProperty('brand');
    expect(jsonLd).not.toHaveProperty('review');
    expect(jsonLd).not.toHaveProperty('aggregateRating');
    expect(jsonLd).not.toHaveProperty('gtin');
  });

  it('omits Product JSON-LD when no real image can be resolved', () => {
    expect(buildProductJsonLd(createProduct({ images: [] }), {
      canonicalPath: '/products/ichiban-figure',
    })).toBeNull();
  });

  it('uses the first Brand tag and omits blank brand names', () => {
    const jsonLd = buildProductJsonLd(createProduct({
      tags: [
        { id: 'series-1', name: 'One Piece', slug: 'one-piece', tagType: 'series' },
        { id: 'brand-1', name: ' Bandai Spirits ', slug: 'bandai-spirits', tagType: 'brand' },
        { id: 'brand-2', name: 'Banpresto', slug: 'banpresto', tagType: 'brand' },
      ],
    }), {
      canonicalPath: '/products/ichiban-figure',
    });

    expect(jsonLd?.brand).toEqual({
      '@type': 'Brand',
      name: 'Bandai Spirits',
    });
    expect(buildProductJsonLd(createProduct({
      tags: [{ id: 'brand-1', name: '   ', slug: 'blank', tagType: 'brand' }],
    }), {
      canonicalPath: '/products/ichiban-figure',
    })).not.toHaveProperty('brand');
  });

  it('omits blank SKUs and keeps Kuji availability tied to real inventory', () => {
    const jsonLd = buildProductJsonLd(createProduct({
      productType: 'kuji',
      sku: '   ',
      inventory: {
        onHand: 0,
        reserved: 0,
        available: 0,
        lowStockThreshold: 0,
      },
    }), {
      canonicalPath: '/products/ichiban-figure',
    });

    expect(jsonLd).not.toBeNull();
    expect(jsonLd).not.toHaveProperty('sku');
    expect(jsonLd?.offers).toMatchObject({
      availability: 'https://schema.org/OutOfStock',
      price: '49.99',
      priceCurrency: 'CAD',
    });
  });

  it('builds BreadcrumbList JSON-LD with absolute canonical item urls', () => {
    expect(buildBreadcrumbListJsonLd([
      { name: 'Home', path: '/' },
      { name: 'Products', path: '/products' },
    ])).toMatchObject({
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          item: 'http://localhost:3001/',
          name: 'Home',
          position: 1,
        },
        {
          '@type': 'ListItem',
          item: 'http://localhost:3001/products',
          name: 'Products',
          position: 2,
        },
      ],
    });
  });

  it('builds product ItemList JSON-LD for listing pages', () => {
    const jsonLd = buildProductItemListJsonLd([
      createProductCard(),
      createProductCard({
        id: 'product-2',
        name: 'Kuji Ticket',
        slug: 'kuji-ticket',
      }),
    ], '/products');

    expect(jsonLd).toMatchObject({
      '@type': 'ItemList',
      numberOfItems: 2,
      url: 'http://localhost:3001/products',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          url: 'http://localhost:3001/products/ichiban-figure',
        },
        {
          '@type': 'ListItem',
          position: 2,
          url: 'http://localhost:3001/products/kuji-ticket',
        },
      ],
    });
    const itemListElement = jsonLd.itemListElement as Array<Record<string, unknown>>;

    expect(itemListElement.every((item) => !('item' in item))).toBe(true);
  });
});
