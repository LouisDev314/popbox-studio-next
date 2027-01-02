import { describe, expect, it } from 'vitest';
import { getFilterSections, parseListingFilters } from '@/lib/storefront-listing-filters';

const NO_FILTERS = parseListingFilters({});
const OPTIONS = { types: ['standard' as const, 'kuji' as const], minPriceCents: 1000, maxPriceCents: 2500, hasInStock: true, hasSoldOut: true };
const rangesOf = (sections: ReturnType<typeof getFilterSections>) => sections.priceRanges.map((range) => range.value);

describe('getFilterSections', () => {
  it('offers the price ranges that hold products', () => {
    expect(rangesOf(getFilterSections(OPTIONS, NO_FILTERS, true))).toEqual(['under-20', '20-40']);
    expect(rangesOf(getFilterSections({ ...OPTIONS, minPriceCents: 2000 }, NO_FILTERS, true))).toEqual([]);
  });

  it('keeps a filter that is on, so it can be turned off', () => {
    const sections = getFilterSections(
      { types: ['kuji'], minPriceCents: 2000, maxPriceCents: 2500, hasInStock: true, hasSoldOut: false },
      parseListingFilters({ price: '60-up', stock: 'in', type: 'standard' }),
      true,
    );

    expect(sections).toMatchObject({ hasStock: true, hasType: true });
    expect(rangesOf(sections)).toEqual(['20-40', '60-up']);
  });

  it('offers only the type when the options can’t be loaded', () => {
    expect(getFilterSections(null, NO_FILTERS, true)).toEqual({ hasStock: false, hasType: true, priceRanges: [] });
    expect(getFilterSections(null, NO_FILTERS, false).hasType).toBe(false);
  });
});
