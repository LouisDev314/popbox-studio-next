import 'server-only';

import axios, { type AxiosRequestConfig } from 'axios';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import getPublicEnvConfig from '@/configs/public-env';
import {
  PUBLIC_COLLECTIONS_CACHE_TAG,
  PUBLIC_STORE_DATA_CACHE_TAG,
  PUBLIC_TAGS_CACHE_TAG,
} from '@/lib/api/public-cache-tags';
import { serverApiClient } from '@/lib/api/server-client';
import type { IBaseApiResponse } from '@/interfaces/api-response';
import type { ICheckoutSuccess } from '@/interfaces/checkout';
import type { IHomepageData, IHomepagePhotos } from '@/interfaces/home';
import type { IFaqListResponse, IPublicFaqItem, IPublicLegalDocument, LegalDocumentType } from '@/interfaces/legal';
import type { IGuestOrderDetail, IGuestTicketView } from '@/interfaces/order';
import type {
  IProduct,
  IProductListPage,
  ISearchResultsPage,
  IProductRecommendationsResponse,
  ICollection,
  ITag,
  ITagFacet,
  IProductFilterOptions,
  productSort,
  productType,
} from '@/interfaces/product';
import type { IEmailAlertSettings } from '@/interfaces/email-alerts';
import type { IStoreBannerSettings } from '@/interfaces/settings';
import type { IShippingSettings } from '@/interfaces/shipping';
import { type ISearchFilters, toSearchApiParams } from '@/lib/storefront-search-filters';
import { normalizePublicShippingSettings } from '@/utils/shipping';

export type PublicProductListFilters = {
  collection?: string;
  cursor?: string;
  page?: number;
  sort?: productSort;
  tag?: string;
  type?: productType;
  minPriceCents?: number;
  maxPriceCents?: number;
  inStock?: true;
};

const publicApiBaseUrl = getPublicEnvConfig().apiBaseUrl;

type PublicRequestOptions = Pick<AxiosRequestConfig, 'signal' | 'timeout'>;

function withCookieHeader(
  config: AxiosRequestConfig | undefined,
  cookieHeader: string | undefined,
): AxiosRequestConfig | undefined {
  if (!cookieHeader) {
    return config;
  }

  return {
    ...config,
    headers: {
      ...config?.headers,
      Cookie: cookieHeader,
    },
  };
}

async function readPublicData<T>(
  path: string,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await serverApiClient.get<IBaseApiResponse<T>>(path, config);
  return response.data.data;
}

// A quiet page may be opened hours after its copy was saved. Past this age it waits for a fresh one.
const OLDEST_COPY_MS = 24 * 60 * 60 * 1000;

/**
 * Keeps a copy of a backend read. A copy older than `revalidate` seconds is still shown at once and refreshed
 * in the background. Errors are never saved, so a 404 or an outage is not remembered.
 */
function cachePublicRead<TArgs extends unknown[], TData>(
  name: string,
  read: (...args: TArgs) => Promise<TData>,
  revalidate: number,
): (...args: TArgs) => Promise<TData> {
  const readCopy = unstable_cache(
    async (...args: TArgs) => ({ data: await read(...args), savedAt: Date.now() }),
    [name, publicApiBaseUrl],
    { revalidate, tags: [PUBLIC_STORE_DATA_CACHE_TAG] },
  );

  return async (...args) => {
    const copy = await readCopy(...args);
    if (Date.now() - copy.savedAt < OLDEST_COPY_MS) {
      return copy.data;
    }

    try {
      return await read(...args);
    } catch (error) {
      if (isPublicApiNotFoundError(error)) throw error;
      return copy.data;
    }
  };
}

export const getPublicHomepageData = cache(async (): Promise<IHomepageData> => {
  return readPublicData<IHomepageData>('/api/v1/home');
});

// Photo choices change less often than inventory. Keep the batch on the store's invalidation tag.
export const getPublicHomepagePhotos = cache(cachePublicRead(
  'storefront-home-photos-v1',
  async (slugs: string) => {
    const photos = await readPublicData<IHomepagePhotos>('/api/v1/home/photos', { params: { slugs } });
    if (!Array.isArray(photos?.images) || !Array.isArray(photos?.prizes)) {
      throw new Error('Invalid homepage photos response.');
    }
    return photos;
  },
  3600,
));

async function readProductsPage(
  filters: PublicProductListFilters,
  requestOptions?: PublicRequestOptions,
): Promise<IProductListPage> {
  return readPublicData<IProductListPage>('/api/v1/products', {
    ...requestOptions,
    params: {
      collection: filters.collection,
      cursor: filters.cursor,
      page: filters.page,
      sort: filters.sort,
      tag: filters.tag,
      type: filters.type,
      minPriceCents: filters.minPriceCents,
      maxPriceCents: filters.maxPriceCents,
      inStock: filters.inStock,
    },
  });
}

const getCachedProductsPage = cachePublicRead('storefront-products-page-v1', readProductsPage, 60);

const MAX_CACHED_LISTING_PAGE = 20;

/**
 * Whether a listing is one the store links to: everything, one collection or one tag. Filters come from the
 * address bar, so caching any combination would let made-up addresses fill the cache.
 */
async function isCacheableListing(filters: PublicProductListFilters): Promise<boolean> {
  const { collection, cursor, page = 1, tag } = filters;
  const hasPriceOrStock = filters.minPriceCents !== undefined || filters.maxPriceCents !== undefined || filters.inStock;

  if (cursor || page > MAX_CACHED_LISTING_PAGE || (collection && tag) || hasPriceOrStock) {
    return false;
  }

  if (!collection && !tag) {
    return true;
  }

  const known = await (collection ? getPublicCollections() : getPublicTags()).catch(() => []);
  return known.some(({ slug }) => slug === (collection ?? tag));
}

export async function getPublicProductsPage(
  filters: PublicProductListFilters,
  requestOptions?: PublicRequestOptions,
): Promise<IProductListPage> {
  // Cancellation and timeout options are for the sitemap, which has a cache of its own.
  if (requestOptions || !await isCacheableListing(filters)) {
    return readProductsPage(filters, requestOptions);
  }

  const { collection, page, sort, tag, type } = filters;
  return getCachedProductsPage({ collection, page, sort, tag, type });
}

/** Whether a listing address points past the last page, where there is nothing for search engines to show. */
export async function isPastLastListingPage(filters: PublicProductListFilters): Promise<boolean> {
  if (!filters.page) {
    return false;
  }

  // A failed request says nothing about the page, so it stays as it is.
  const listing = await getPublicProductsPage(filters).catch(() => null);

  return listing?.items.length === 0;
}

/** May be a saved copy. The product page follows it with live stock and prices (`useLiveProduct`). */
export const getPublicProductBySlug = cache(cachePublicRead(
  'storefront-product-v1',
  (slug: string) => readPublicData<IProduct>(`/api/v1/products/${slug}`),
  60,
));

export const getPublicProductRecommendations = cache(cachePublicRead(
  'storefront-recommendations-v1',
  (slug: string) => readPublicData<IProductRecommendationsResponse>(`/api/v1/products/${slug}/recommendations`),
  300,
));

// Divides evenly into the 2/3/4/6-column product grid (openapi: limit ≤ 50, page ≤ 100).
export const SEARCH_RESULTS_PAGE_SIZE = 24;
export const SEARCH_RESULTS_MAX_PAGE = 100;

export async function getPublicSearchResults(
  query: string,
  page: number,
  filters: ISearchFilters,
): Promise<ISearchResultsPage> {
  return readPublicData<ISearchResultsPage>('/api/v1/search', {
    params: {
      q: query,
      limit: SEARCH_RESULTS_PAGE_SIZE,
      page,
      ...toSearchApiParams(filters),
    },
  });
}

export async function getPublicCheckoutSuccess(sessionId: string): Promise<ICheckoutSuccess> {
  return readPublicData<ICheckoutSuccess>('/api/v1/checkout/success', {
    params: {
      session_id: sessionId,
    },
  });
}

export const getPublicLegalDocument = cache(cachePublicRead(
  'storefront-legal-v1',
  (type: LegalDocumentType) => readPublicData<IPublicLegalDocument>(`/api/v1/legal/${type}`),
  300,
));

export const getPublicShippingSettings = cache(cachePublicRead(
  'storefront-shipping-v1',
  async (): Promise<IShippingSettings> => (
    normalizePublicShippingSettings(await readPublicData<unknown>('/api/v1/settings/shipping'))
  ),
  300,
));

const getCachedStoreBanner = unstable_cache(
  // Every page's header waits for this, so give up early; the browser asks again either way.
  () => readPublicData<IStoreBannerSettings>('/api/v1/settings/store-banner', { timeout: 2_000 }),
  ['storefront-banner-v1', publicApiBaseUrl],
  // The banner is on every page, so this is also how often a prebuilt page is rebuilt.
  { revalidate: 300 },
);

export const getPublicStoreBanner = cache(getCachedStoreBanner);

const getCachedEmailAlertSettings = unstable_cache(
  () => readPublicData<IEmailAlertSettings>('/api/v1/settings/email-alerts', { timeout: 2_000 }),
  ['storefront-email-alerts-v1', publicApiBaseUrl],
  { revalidate: 300 },
);

/** Whether to show the email sign-up forms. Off when the backend can't take sign-ups or doesn't answer. */
export const getPublicEmailAlertsEnabled = cache(async (): Promise<boolean> => (
  getCachedEmailAlertSettings().then(({ enabled }) => enabled).catch(() => false)
));

export const getPublicFaqItems = cache(async (): Promise<IPublicFaqItem[]> => {
  const { items } = await readPublicData<IFaqListResponse>('/api/v1/legal/faq');
  return items;
});

async function readPublicCollections(requestOptions?: PublicRequestOptions): Promise<ICollection[]> {
  const collections = await readPublicData<ICollection[]>('/api/v1/collections', requestOptions);
  if (!Array.isArray(collections)) {
    throw new Error('Invalid public collections response.');
  }
  return collections;
}

const getCachedCollections = unstable_cache(
  () => readPublicCollections(),
  ['storefront-collections-v1', publicApiBaseUrl],
  { revalidate: 300, tags: [PUBLIC_COLLECTIONS_CACHE_TAG] },
);

export const getPublicCollections = cache(async (
  requestOptions?: PublicRequestOptions,
): Promise<ICollection[]> => {
  // Explicit cancellation/timeout options are for the all-or-nothing sitemap traversal.
  // They must not become part of a persistent cache key.
  return requestOptions ? readPublicCollections(requestOptions) : getCachedCollections();
});

async function readPublicTags<T extends ITag>(path: string, requestOptions?: PublicRequestOptions): Promise<T[]> {
  const tags = await readPublicData<T[]>(path, requestOptions);
  if (!Array.isArray(tags)) {
    throw new Error('Invalid public tags response.');
  }
  return tags;
}

const getCachedTags = unstable_cache(
  () => readPublicTags<ITag>('/api/v1/tags'),
  ['storefront-tags-v2', publicApiBaseUrl],
  { revalidate: 300, tags: [PUBLIC_TAGS_CACHE_TAG] },
);

export const getPublicTags = cache(async (requestOptions?: PublicRequestOptions): Promise<ITag[]> => (
  requestOptions ? readPublicTags<ITag>('/api/v1/tags', requestOptions) : getCachedTags()
));

const getCachedTagFacets = unstable_cache(
  () => readPublicTags<ITagFacet>('/api/v1/tags/facets'),
  ['storefront-tag-facets-v1', publicApiBaseUrl],
  { revalidate: 300, tags: [PUBLIC_TAGS_CACHE_TAG] },
);

/** Every tag with active products, and how many it has across the whole store. */
export const getPublicTagFacets = cache(async (requestOptions?: PublicRequestOptions): Promise<ITagFacet[]> => (
  requestOptions ? readPublicTags<ITagFacet>('/api/v1/tags/facets', requestOptions) : getCachedTagFacets()
));

const getCachedListingTags = cachePublicRead('storefront-listing-tags-v1', readListingTags, 300);

async function readListingTags(filters: Omit<PublicProductListFilters, 'cursor' | 'page' | 'sort'>): Promise<ITag[]> {
  return readPublicData<ITag[]>('/api/v1/tags/facets', {
    params: {
      collection: filters.collection,
      tag: filters.tag,
      type: filters.type,
      minPriceCents: filters.minPriceCents,
      maxPriceCents: filters.maxPriceCents,
      inStock: filters.inStock,
    },
  });
}

/**
 * Filter options for one listing: only tags that have products there, with counts. Falls back to the
 * full tag list (no counts) if that request fails, so filters never disappear.
 */
export async function getPublicListingTags(
  filters: Omit<PublicProductListFilters, 'cursor' | 'page' | 'sort'>,
): Promise<ITag[]> {
  try {
    if (!await isCacheableListing(filters)) {
      return await readListingTags(filters);
    }

    const { collection, tag, type } = filters;
    return await getCachedListingTags({ collection, tag, type });
  } catch {
    return getPublicTags();
  }
}

type PublicListingScope = Pick<PublicProductListFilters, 'collection' | 'tag' | 'type'>;

async function readFilterOptions(scope: PublicListingScope): Promise<IProductFilterOptions> {
  return readPublicData<IProductFilterOptions>('/api/v1/products/filter-options', { params: scope });
}

const getCachedFilterOptions = cachePublicRead('storefront-filter-options-v1', readFilterOptions, 300);

/** What a page's products differ in, or null if that can't be loaded, so the page still works without it. */
export async function getPublicFilterOptions(scope: PublicListingScope): Promise<IProductFilterOptions | null> {
  try {
    const { collection, tag, type } = scope;
    const read = await isCacheableListing({ collection, tag }) ? getCachedFilterOptions : readFilterOptions;
    return await read({ collection, tag, type });
  } catch {
    return null;
  }
}

export async function getPublicGuestOrder(
  publicId: string,
  cookieHeader?: string,
): Promise<IGuestOrderDetail> {
  return readPublicData<IGuestOrderDetail>(
    `/api/v1/orders/${publicId}`,
    withCookieHeader(undefined, cookieHeader),
  );
}

export async function getPublicGuestTickets(
  publicId: string,
  cookieHeader?: string,
): Promise<IGuestTicketView> {
  return readPublicData<IGuestTicketView>(
    `/api/v1/orders/${publicId}/tickets`,
    withCookieHeader(undefined, cookieHeader),
  );
}

export function isPublicApiNotFoundError(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 404;
}

export function getPublicApiErrorStatus(error: unknown): number | null {
  if (!axios.isAxiosError(error)) {
    return null;
  }

  return error.response?.status ?? null;
}
