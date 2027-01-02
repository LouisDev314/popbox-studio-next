'use client';

import { type ReactNode, useOptimistic, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { FilterDrawer } from '@/components/product/filter-drawer';
import { FiltersButton, SortSelect } from '@/components/product/listing-controls';
import { ListingFilterPanel } from '@/components/product/listing-filter-panel';
import { ProductGridDenseSkeleton } from '@/components/product/product-grid-dense';
import { useStickyResults } from '@/hooks/use-sticky-results';
import type { ITag } from '@/interfaces/product';
import {
  BEST_MATCH_SORT,
  buildSearchHref,
  clearSearchFilters,
  countSearchFilters,
  type ISearchFilters,
  parseSearchSort,
  SEARCH_SORT_ITEMS,
} from '@/lib/storefront-search-filters';

interface ISearchResultsListingProps {
  availableTags: ITag[];
  children: ReactNode;
  filters: ISearchFilters;
  heading: ReactNode;
  query: string;
  skeletonCount: number;
}

/** Sorting and filters around the results. The address holds every choice, so Back and shared links keep them. */
export function SearchResultsListing(props: ISearchResultsListingProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // Shows a choice at once, and returns to the address if the results can't load.
  const [filters, setOptimisticFilters] = useOptimistic(props.filters);
  const [draftFilters, setDraftFilters] = useState(props.filters);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const filtersButtonRef = useRef<HTMLButtonElement | null>(null);
  const resultsRef = useStickyResults();

  const applyFilters = (nextFilters: ISearchFilters) => {
    const nextHref = buildSearchHref(props.query, nextFilters);

    if (nextHref === buildSearchHref(props.query, filters)) {
      return;
    }

    // push, not replace: Back undoes a change instead of leaving the results.
    startTransition(() => {
      setOptimisticFilters(nextFilters);
      router.push(nextHref, { scroll: false });
    });
  };

  const handleDrawerOpenChange = (open: boolean) => {
    if (open) {
      setDraftFilters(filters);
    }

    setIsDrawerOpen(open);
  };

  return (
    <>
      <div className="mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
        {props.heading}
        <div className="flex flex-wrap items-center gap-3">
          <FiltersButton
            appliedCount={countSearchFilters(filters)}
            ref={filtersButtonRef}
            isOpen={isDrawerOpen}
            onClick={() => handleDrawerOpenChange(true)}
          />
          <SortSelect
            id="search-sort-select"
            items={SEARCH_SORT_ITEMS}
            label="Sort results"
            onChange={(value) => applyFilters({ ...filters, sort: parseSearchSort(value) })}
            value={filters.sort ?? BEST_MATCH_SORT}
          />
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-10">
        <aside className="hidden lg:block">
          <ListingFilterPanel
            availableTags={props.availableTags}
            filters={filters}
            onChange={applyFilters}
            onClear={() => applyFilters(clearSearchFilters(filters))}
            variant="sidebar"
          />
        </aside>

        <section ref={resultsRef} aria-label="Results" aria-busy={isPending} className="min-w-0 lg:sticky lg:self-start">
          {isPending ? (
            <div role="status">
              <span className="sr-only">Updating results</span>
              <ProductGridDenseSkeleton count={props.skeletonCount} className="px-0.5" />
            </div>
          ) : props.children}
        </section>
      </div>

      <FilterDrawer
        canClear={countSearchFilters(draftFilters) > 0}
        isOpen={isDrawerOpen}
        onApply={() => {
          applyFilters(draftFilters);
          setIsDrawerOpen(false);
        }}
        onClear={() => setDraftFilters(clearSearchFilters)}
        onOpenChange={handleDrawerOpenChange}
        triggerRef={filtersButtonRef}
      >
        <ListingFilterPanel
          availableTags={props.availableTags}
          filters={draftFilters}
          onChange={setDraftFilters}
          onClear={() => setDraftFilters(clearSearchFilters)}
          variant="drawer"
        />
      </FilterDrawer>
    </>
  );
}
