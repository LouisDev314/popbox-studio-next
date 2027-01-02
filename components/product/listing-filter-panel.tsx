'use client';

import { FilterCheckboxRow, FilterOptionButton, FilterPanelContent, type TFilterPanelVariant } from '@/components/product/filter-panel-content';
import type { ITag } from '@/interfaces/product';
import { normalizeTagSlug, parseProductTypeParam } from '@/lib/storefront-product-filters';
import { cn } from '@/lib/utils';
import { ALL_FILTER_SECTIONS, type IFilterSections, type IListingFilters } from '@/lib/storefront-listing-filters';

// The first section needs no line above it.
const SECTION_DIVIDER = 'not-first:border-t not-first:border-border/70 not-first:pt-5';

interface IListingFilterPanelProps<TFilters extends IListingFilters> {
  availableTags: ITag[];
  filters: TFilters;
  onChange: (filters: TFilters) => void;
  onClear: () => void;
  /** Which filters to offer besides tags. All of them unless the page says otherwise. */
  sections?: IFilterSections;
  variant: TFilterPanelVariant;
}

/** Type, price, stock and tag filters, in the sidebar or the drawer. */
export function ListingFilterPanel<TFilters extends IListingFilters>(props: IListingFilterPanelProps<TFilters>) {
  const { filters, onChange, sections = ALL_FILTER_SECTIONS, variant } = props;
  const priceOptions = [{ label: 'Any price', value: undefined }, ...sections.priceRanges];
  const Heading = variant === 'drawer' ? 'h3' : 'h2';

  const handleTagToggle = (tagSlug: string) => {
    const slug = normalizeTagSlug(tagSlug);
    const tags = filters.tags.includes(slug)
      ? filters.tags.filter((value) => value !== slug)
      : [...filters.tags, slug];

    onChange({ ...filters, tags });
  };

  return (
    <FilterPanelContent
      availableTags={props.availableTags}
      selectedTags={filters.tags}
      selectedType={filters.type}
      hasTypeFilter={sections.hasType}
      onClearAll={props.onClear}
      onTagToggle={handleTagToggle}
      onTypeChange={(value) => onChange({ ...filters, type: parseProductTypeParam(value) })}
      variant={variant}
    >
      {sections.priceRanges.length > 0 ? (
        <section className={cn('space-y-3', SECTION_DIVIDER)}>
          <Heading className="text-base font-semibold text-foreground">Price</Heading>
          <div role="group" aria-label="Price filters" className="flex flex-wrap gap-2">
            {priceOptions.map((option) => (
              <FilterOptionButton
                key={option.label}
                label={option.label}
                isSelected={option.value === filters.price}
                onClick={() => onChange({ ...filters, price: option.value })}
              />
            ))}
          </div>
        </section>
      ) : null}

      {sections.hasStock ? (
        <section className={cn('space-y-1', SECTION_DIVIDER)}>
          <Heading className="text-base font-semibold text-foreground">Availability</Heading>
          <FilterCheckboxRow
            checked={filters.inStock}
            id={`listing-filter-${variant}-in-stock`}
            label="In stock only"
            onChange={() => onChange({ ...filters, inStock: !filters.inStock })}
            variant={variant}
          />
        </section>
      ) : null}
    </FilterPanelContent>
  );
}
