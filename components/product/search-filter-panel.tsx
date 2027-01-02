'use client';

import { FilterCheckboxRow, FilterOptionButton, FilterPanelContent, type TFilterPanelVariant } from '@/components/product/filter-panel-content';
import type { ITag } from '@/interfaces/product';
import { normalizeTagSlug, parseProductTypeParam } from '@/lib/storefront-product-filters';
import { clearSearchFilters, type ISearchFilters, SEARCH_PRICE_RANGES } from '@/lib/storefront-search-filters';

const PRICE_OPTIONS = [{ label: 'Any price', value: undefined }, ...SEARCH_PRICE_RANGES];

interface ISearchFilterPanelProps {
  availableTags: ITag[];
  filters: ISearchFilters;
  onChange: (filters: ISearchFilters) => void;
  variant: TFilterPanelVariant;
}

/** The listing's filters plus price and stock. */
export function SearchFilterPanel(props: ISearchFilterPanelProps) {
  const { filters, onChange, variant } = props;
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
      onClearAll={() => onChange(clearSearchFilters(filters))}
      onTagToggle={handleTagToggle}
      onTypeChange={(value) => onChange({ ...filters, type: parseProductTypeParam(value) })}
      variant={variant}
    >
      <section className="space-y-3 border-t border-border/70 pt-5">
        <Heading className="text-base font-semibold text-foreground">Price</Heading>
        <div role="group" aria-label="Price filters" className="flex flex-wrap gap-2">
          {PRICE_OPTIONS.map((option) => (
            <FilterOptionButton
              key={option.label}
              label={option.label}
              isSelected={option.value === filters.price}
              onClick={() => onChange({ ...filters, price: option.value })}
            />
          ))}
        </div>
      </section>

      <section className="space-y-1 border-t border-border/70 pt-5">
        <Heading className="text-base font-semibold text-foreground">Availability</Heading>
        <FilterCheckboxRow
          checked={filters.inStock}
          id={`search-filter-${variant}-in-stock`}
          label="In stock only"
          onChange={() => onChange({ ...filters, inStock: !filters.inStock })}
          variant={variant}
        />
      </section>
    </FilterPanelContent>
  );
}
