import { describe, expect, it } from 'vitest';
import { parseSearchFilters, SEARCH_SORT_ITEMS, toSearchApiParams } from '@/lib/storefront-search-filters';

describe('search filters', () => {
  it('sends the API nothing for a plain search', () => {
    expect(Object.values(toSearchApiParams(parseSearchFilters({ q: 'plush' }))).filter((value) => value !== undefined)).toEqual([]);
  });

  it('turns a price range into cents that match its label', () => {
    expect(toSearchApiParams(parseSearchFilters({ price: 'under-20' }))).toMatchObject({ minPriceCents: undefined, maxPriceCents: 1999 });
    expect(toSearchApiParams(parseSearchFilters({ price: '20-40' }))).toMatchObject({ minPriceCents: 2000, maxPriceCents: 4000 });
    expect(toSearchApiParams(parseSearchFilters({ price: '60-up' }))).toMatchObject({ minPriceCents: 6000, maxPriceCents: undefined });
  });

  it('starts the sort menu with best match', () => {
    expect(SEARCH_SORT_ITEMS.map((item) => item.label)).toEqual([
      'Best match', 'Newest', 'Price: Low to High', 'Price: High to Low', 'Name (A-Z)', 'Name (Z-A)',
    ]);
  });
});
