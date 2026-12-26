import 'server-only';

import axios, { type AxiosRequestConfig } from 'axios';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import getPublicEnvConfig from '@/configs/public-env';
import { PUBLIC_COLLECTIONS_CACHE_TAG, PUBLIC_TAGS_CACHE_TAG } from '@/lib/api/public-cache-tags';
import { serverApiClient } from '@/lib/api/server-client';
import type { IBaseApiResponse } from '@/interfaces/api-response';
import type { ICheckoutSuccess } from '@/interfaces/checkout';
import type { IHomepageData } from '@/interfaces/home';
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
  productSort,
  productType,
} from '@/interfaces/product';
import type { IEmailAlertSettings } from '@/interfaces/email-alerts';
import type { IStoreBannerSettings } from '@/interfaces/settings';
import type { IShippingSettings } from '@/interfaces/shipping';
import { normalizePublicShippingSettings } from '@/utils/shipping';

export type PublicProductListFilters = {
  collection?: string;
  cursor?: string;
  page?: number;
  sort?: productSort;
  tag?: string;
  type?: productType;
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

export const getPublicHomepageData = cache(async (): Promise<IHomepageData> => {
  return readPublicData<IHomepageData>('/api/v1/home');
});

export async function getPublicProductsPage(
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
    },
  });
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

export const getPublicProductBySlug = cache(async (slug: string): Promise<IProduct> => {
  return readPublicData<IProduct>(`/api/v1/products/${slug}`);
});

export const getPublicProductRecommendations = cache(
  async (slug: string): Promise<IProductRecommendationsResponse> => {
    return readPublicData<IProductRecommendationsResponse>(`/api/v1/products/${slug}/recommendations`);
  },
);

// Divides evenly into the 2/3/4/6-column product grid (openapi: limit ≤ 50, page ≤ 100).
export const SEARCH_RESULTS_PAGE_SIZE = 24;
export const SEARCH_RESULTS_MAX_PAGE = 100;

export async function getPublicSearchResults(query: string, page = 1): Promise<ISearchResultsPage> {
  return readPublicData<ISearchResultsPage>('/api/v1/search', {
    params: {
      q: query,
      limit: SEARCH_RESULTS_PAGE_SIZE,
      page,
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

export const getPublicLegalDocument = cache(
  async (type: LegalDocumentType): Promise<IPublicLegalDocument> => {
    return readPublicData<IPublicLegalDocument>(`/api/v1/legal/${type}`);
  },
);

export const getPublicShippingSettings = cache(async (): Promise<IShippingSettings> => {
  const settings = await readPublicData<unknown>('/api/v1/settings/shipping');

  return normalizePublicShippingSettings(settings);
});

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

/**
 * Filter options for one listing: only tags that have products there, with counts. Falls back to the
 * full tag list (no counts) if that request fails, so filters never disappear.
 */
export async function getPublicListingTags(
  filters: Pick<PublicProductListFilters, 'collection' | 'tag' | 'type'>,
): Promise<ITag[]> {
  try {
    return await readPublicData<ITag[]>('/api/v1/tags/facets', {
      params: {
        collection: filters.collection,
        tag: filters.tag,
        type: filters.type,
      },
    });
  } catch {
    return getPublicTags();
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
