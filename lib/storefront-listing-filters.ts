import type { IProductFilterOptions, productType } from '@/interfaces/product';
import {
  getFirstParamValue,
  parseProductTypeParam,
  parseTagSearchParam,
  serializeTagSearchParam,
} from '@/lib/storefront-product-filters';

/** Each range includes the prices in its label, so a $40 item is in both ranges that name $40. */
export const PRICE_RANGES = [
  { label: 'Under $20', value: 'under-20', minCents: undefined, maxCents: 19_99 },
  { label: '$20 to $40', value: '20-40', minCents: 20_00, maxCents: 40_00 },
  { label: '$40 to $60', value: '40-60', minCents: 40_00, maxCents: 60_00 },
  { label: '$60 and up', value: '60-up', minCents: 60_00, maxCents: undefined },
] as const;

export type TPriceRange = (typeof PRICE_RANGES)[number]['value'];

/** The filters that product pages and search results share. */
export interface IListingFilters {
  inStock: boolean;
  price?: TPriceRange;
  tags: string[];
  type?: productType;
}

export interface IFilterSections {
  hasStock: boolean;
  hasType: boolean;
  priceRanges: ReadonlyArray<(typeof PRICE_RANGES)[number]>;
}

export const ALL_FILTER_SECTIONS: IFilterSections = { hasStock: true, hasType: true, priceRanges: PRICE_RANGES };

export function parsePriceRange(value: string | null | undefined): TPriceRange | undefined {
  return PRICE_RANGES.find((range) => range.value === value)?.value;
}

export function parseListingFilters(params: Record<string, string | string[] | undefined>): IListingFilters {
  return {
    inStock: getFirstParamValue(params.stock) === 'in',
    price: parsePriceRange(getFirstParamValue(params.price)),
    tags: parseTagSearchParam(params.tag),
    type: parseProductTypeParam(params.type),
  };
}

export function setListingFilterParams(params: URLSearchParams, filters: IListingFilters) {
  const entries = {
    type: filters.type,
    tag: serializeTagSearchParam(filters.tags),
    price: filters.price,
    stock: filters.inStock ? 'in' : undefined,
  };

  for (const [name, value] of Object.entries(entries)) {
    if (value) {
      params.set(name, value);
    } else {
      params.delete(name);
    }
  }
}

/** Only what is set, so an API that doesn't know these filters still answers a plain listing. */
export function toPriceStockApiParams(filters: Pick<IListingFilters, 'inStock' | 'price'>) {
  const range = PRICE_RANGES.find((item) => item.value === filters.price);

  return {
    minPriceCents: range?.minCents,
    maxPriceCents: range?.maxCents,
    inStock: filters.inStock || undefined,
  };
}

/**
 * The filters worth showing on a product page: only those that would leave some products out. One that is
 * already on always shows, so it can be turned off. Without `options`, only the type is offered, and only
 * where `isTypeKnown` says the page can have both.
 */
export function getFilterSections(
  options: IProductFilterOptions | null,
  filters: IListingFilters,
  isTypeKnown: boolean,
): IFilterSections {
  const { minPriceCents = null, maxPriceCents = null } = options ?? {};
  const priceRanges = PRICE_RANGES.filter((range) => (
    range.value === filters.price
    || (minPriceCents !== null && maxPriceCents !== null
      && (range.minCents ?? 0) <= maxPriceCents && (range.maxCents ?? Infinity) >= minPriceCents)
  ));

  return {
    hasStock: filters.inStock || Boolean(options?.hasInStock && options.hasSoldOut),
    hasType: Boolean(filters.type) || (options ? options.types.length > 1 : isTypeKnown),
    priceRanges: filters.price || priceRanges.length > 1 ? priceRanges : [],
  };
}
