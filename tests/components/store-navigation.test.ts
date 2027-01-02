import { describe, expect, it } from 'vitest';
import {
  FEATURED_NAV_HREF,
  getActiveTopLevelNavKey,
  getStorefrontSortHref,
  getStorefrontSortValue,
  isFeaturedSortAvailable,
  PRIMARY_NAV_ITEMS,
  TRENDING_NAV_HREF,
} from '@/components/layout/store-navigation';

function expectHref(
  href: string,
  pathname: string,
  expectedSearchParams: Record<string, string>,
) {
  const [resolvedPathname, queryString = ''] = href.split('?');
  const searchParams = new URLSearchParams(queryString);

  expect(resolvedPathname).toBe(pathname);
  expect(Object.fromEntries(searchParams.entries())).toEqual(expectedSearchParams);
}

describe('primary navigation order', () => {
  it('lists the curated pages before Show All', () => {
    expect(PRIMARY_NAV_ITEMS.map((item) => item.label)).toEqual([
      'Trending',
      'Featured',
      'Show All',
      'Ichiban Kuji',
      'Anime Merchandise',
    ]);
  });
});

describe('store navigation sort routing', () => {
  it('keeps the shopper on a filtered listing when sorting by trending', () => {
    expectHref(
      getStorefrontSortHref({
        pathname: '/products',
        searchParams: new URLSearchParams('type=kuji&tag=anime&page=3'),
        sort: 'trending',
      }),
      '/products',
      {
        type: 'kuji',
        tag: 'anime',
        sort: 'trending',
      },
    );
    expect(TRENDING_NAV_HREF).toBe('/products?sort=trending');
  });

  it('keeps the collection query param when re-sorting', () => {
    expectHref(
      getStorefrontSortHref({
        pathname: '/products',
        searchParams: new URLSearchParams('collection=sale&type=standard'),
        sort: 'price_asc',
      }),
      '/products',
      {
        collection: 'sale',
        type: 'standard',
        sort: 'price_asc',
      },
    );
  });

  it('stays in the featured collection for every sort and drops the param for featured order', () => {
    expectHref(
      getStorefrontSortHref({
        pathname: '/collections/featured',
        searchParams: new URLSearchParams('type=standard&tag=anime'),
        sort: 'newest',
      }),
      FEATURED_NAV_HREF,
      {
        type: 'standard',
        tag: 'anime',
        sort: 'newest',
      },
    );
    expectHref(
      getStorefrontSortHref({
        pathname: '/collections/featured',
        searchParams: new URLSearchParams('sort=price_asc'),
        sort: 'featured',
      }),
      FEATURED_NAV_HREF,
      {},
    );
  });

  it('keeps sorts on collection routes and treats newest as the default elsewhere', () => {
    expectHref(
      getStorefrontSortHref({
        pathname: '/collections/sale',
        searchParams: new URLSearchParams('tag=anime'),
        sort: 'price_desc',
      }),
      '/collections/sale',
      {
        tag: 'anime',
        sort: 'price_desc',
      },
    );
    expectHref(
      getStorefrontSortHref({
        pathname: '/collections/sale/',
        searchParams: new URLSearchParams('sort=price_desc'),
        sort: 'newest',
      }),
      '/collections/sale',
      {},
    );
  });

  it('offers featured order only on the featured collection', () => {
    expect(isFeaturedSortAvailable('/collections/featured')).toBe(true);
    expect(isFeaturedSortAvailable('/collections/featured/')).toBe(true);
    expect(isFeaturedSortAvailable('/products')).toBe(false);
    expect(isFeaturedSortAvailable('/collections/sale')).toBe(false);
  });

  it('marks the type nav item active when a type listing is sorted by trending', () => {
    expect(getActiveTopLevelNavKey('/products', new URLSearchParams('type=kuji&sort=trending'))).toBe('kuji');
    expect(getActiveTopLevelNavKey('/products', new URLSearchParams('sort=trending'))).toBe('trending');
  });

  it('derives the selected storefront sort from the current route context', () => {
    expect(getStorefrontSortValue('/collections/featured', new URLSearchParams())).toBe('featured');
    expect(getStorefrontSortValue('/products', new URLSearchParams())).toBe('newest');
    expect(getStorefrontSortValue('/products', new URLSearchParams('sort=trending'))).toBe('trending');
  });
});
