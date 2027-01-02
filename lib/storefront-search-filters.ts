import type { productType } from '@/interfaces/product';
import {
  getFirstParamValue,
  parseProductTypeParam,
  parseTagSearchParam,
  PRODUCT_SORT_ITEMS,
  serializeTagSearchParam,
} from '@/lib/storefront-product-filters';

const SEARCH_SORTS = ['newest', 'price_asc', 'price_desc', 'name_asc', 'name_desc'] as const;

export type TSearchSort = (typeof SEARCH_SORTS)[number];

/** The sort menu's value for the default order. It never reaches the address or the API. */
export const BEST_MATCH_SORT = 'best_match';

export const SEARCH_SORT_ITEMS = [
  { label: 'Best match', value: BEST_MATCH_SORT },
  ...PRODUCT_SORT_ITEMS.filter((item) => (SEARCH_SORTS as readonly string[]).includes(item.value)),
];

/** Each range includes the prices in its label, so a $40 item is in both ranges that name $40. */
export const SEARCH_PRICE_RANGES = [
  { label: 'Under $20', value: 'under-20', minCents: undefined, maxCents: 19_99 },
  { label: '$20 to $40', value: '20-40', minCents: 20_00, maxCents: 40_00 },
  { label: '$40 to $60', value: '40-60', minCents: 40_00, maxCents: 60_00 },
  { label: '$60 and up', value: '60-up', minCents: 60_00, maxCents: undefined },
] as const;

export type TSearchPriceRange = (typeof SEARCH_PRICE_RANGES)[number]['value'];

export interface ISearchFilters {
  inStock: boolean;
  price?: TSearchPriceRange;
  sort?: TSearchSort;
  tags: string[];
  type?: productType;
}

type TSearchParams = Record<string, string | string[] | undefined>;

export function parseSearchSort(value: string | null | undefined): TSearchSort | undefined {
  return SEARCH_SORTS.find((sort) => sort === value);
}

export function parseSearchPriceRange(value: string | null | undefined): TSearchPriceRange | undefined {
  return SEARCH_PRICE_RANGES.find((range) => range.value === value)?.value;
}

export function parseSearchFilters(params: TSearchParams): ISearchFilters {
  return {
    inStock: getFirstParamValue(params.stock) === 'in',
    price: parseSearchPriceRange(getFirstParamValue(params.price)),
    sort: parseSearchSort(getFirstParamValue(params.sort)),
    tags: parseTagSearchParam(params.tag),
    type: parseProductTypeParam(params.type),
  };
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
  const entries = {
    type: filters.type,
    tag: serializeTagSearchParam(filters.tags),
    price: filters.price,
    stock: filters.inStock ? 'in' : undefined,
    sort: filters.sort,
    page: page > 1 ? String(page) : undefined,
  };

  for (const [name, value] of Object.entries(entries)) {
    if (value) {
      params.set(name, value);
    }
  }

  return `/search/results?${params.toString()}`;
}

/** Only what is set, so an API that doesn't know these filters still answers a plain search. */
export function toSearchApiParams(filters: ISearchFilters) {
  const range = SEARCH_PRICE_RANGES.find((item) => item.value === filters.price);

  return {
    sort: filters.sort,
    type: filters.type,
    tag: serializeTagSearchParam(filters.tags),
    minPriceCents: range?.minCents,
    maxPriceCents: range?.maxCents,
    inStock: filters.inStock || undefined,
  };
}
