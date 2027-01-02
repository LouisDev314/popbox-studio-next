import {
  type IListingFilters,
  parseListingFilters,
  setListingFilterParams,
  toPriceStockApiParams,
} from '@/lib/storefront-listing-filters';
import { getFirstParamValue, PRODUCT_SORT_ITEMS, serializeTagSearchParam } from '@/lib/storefront-product-filters';

const SEARCH_SORTS = ['newest', 'price_asc', 'price_desc', 'name_asc', 'name_desc'] as const;

export type TSearchSort = (typeof SEARCH_SORTS)[number];

/** The sort menu's value for the default order. It never reaches the address or the API. */
export const BEST_MATCH_SORT = 'best_match';

export const SEARCH_SORT_ITEMS = [
  { label: 'Best match', value: BEST_MATCH_SORT },
  ...PRODUCT_SORT_ITEMS.filter((item) => (SEARCH_SORTS as readonly string[]).includes(item.value)),
];

export interface ISearchFilters extends IListingFilters {
  sort?: TSearchSort;
}

export function parseSearchSort(value: string | null | undefined): TSearchSort | undefined {
  return SEARCH_SORTS.find((sort) => sort === value);
}

export function parseSearchFilters(params: Record<string, string | string[] | undefined>): ISearchFilters {
  return { ...parseListingFilters(params), sort: parseSearchSort(getFirstParamValue(params.sort)) };
}

/** How many filters are on. Sorting hides nothing, so it isn't one. */
export function countSearchFilters(filters: ISearchFilters) {
  return filters.tags.length + [filters.type, filters.price, filters.inStock].filter(Boolean).length;
}

export function clearSearchFilters(filters: ISearchFilters): ISearchFilters {
  return { inStock: false, sort: filters.sort, tags: [] };
}

export function buildSearchHref(query: string, filters: ISearchFilters, page = 1) {
  const params = new URLSearchParams({ q: query });
  setListingFilterParams(params, filters);

  if (filters.sort) {
    params.set('sort', filters.sort);
  }

  if (page > 1) {
    params.set('page', String(page));
  }

  return `/search/results?${params.toString()}`;
}

export function toSearchApiParams(filters: ISearchFilters) {
  return {
    sort: filters.sort,
    type: filters.type,
    tag: serializeTagSearchParam(filters.tags),
    ...toPriceStockApiParams(filters),
  };
}
