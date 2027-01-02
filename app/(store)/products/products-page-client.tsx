'use client';

import { type MouseEvent, useOptimistic, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { IProductFilterOptions, IProductListPage, ITag, productType } from '@/interfaces/product';
import { getStorefrontSortHref, isFeaturedSortAvailable } from '@/components/layout/store-navigation';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { ProductGridDense, ProductGridDenseSkeleton } from '@/components/product/product-grid-dense';
import { DENSE_PRODUCT_IMAGE_SIZES, FILTERED_PRODUCT_IMAGE_SIZES } from '@/components/product/product-tile-dense';
import { FilterDrawer } from '@/components/product/filter-drawer';
import { FiltersButton, SortSelect } from '@/components/product/listing-controls';
import { ListingFilterPanel } from '@/components/product/listing-filter-panel';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useStickyResults } from '@/hooks/use-sticky-results';
import { Loader2 } from 'lucide-react';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import {
  formatCollectionLabel,
  parseStorefrontProductSortParam,
  PRODUCT_SORT_ITEMS,
  serializeTagSearchParam,
  storefrontProductSort,
} from '@/lib/storefront-product-filters';
import { getFilterSections, type IListingFilters, setListingFilterParams } from '@/lib/storefront-listing-filters';
import type { TBreadcrumbItem } from '@/lib/seo';
import { getPaginationItems, getTotalPages } from '@/utils/pagination';

interface IProductsPageClientProps {
  availableTags: ITag[];
  basePath?: string;
  breadcrumbs: TBreadcrumbItem[];
  /** Null when it couldn't be loaded. */
  filterOptions: IProductFilterOptions | null;
  filters: IListingFilters;
  /** False for a listing that tags can't narrow, such as one character's page. */
  hasTagFilter?: boolean;
  headingTitle?: string;
  initialCollection?: string;
  initialPage: IProductListPage | null;
  initialPageNumber?: number;
  initialSort: storefrontProductSort;
}

interface IProductsResultsProps {
  imageSizes: string;
  isInitialError: boolean;
  listId: string;
  listName: string;
  /** Offered in the empty state when filters caused it. */
  onClearFilters?: () => void;
  onRetry: () => void;
  products: IProductListPage['items'];
}

interface IProductsListingSectionProps extends IProductsResultsProps {
  totalCount?: number;
  buildPageHref: (page: number) => string;
  currentPage: number;
  hasActiveFilters: boolean;
  isRoutePending: boolean;
  onPageChange: (page: number) => void;
  pendingSkeletonCount: number;
  totalPages?: number;
}

interface IProductsPaginationProps {
  buildPageHref: (page: number) => string;
  currentPage: number;
  isRoutePending: boolean;
  onPageChange: (page: number) => void;
  totalPages: number;
}

// The type is which page this is ("Ichiban Kuji"), so it neither counts as a filter nor clears with them.
function countFilters(filters: IListingFilters) {
  return filters.tags.length + [filters.price, filters.inStock].filter(Boolean).length;
}

function clearFilters(filters: IListingFilters): IListingFilters {
  return { inStock: false, tags: [], type: filters.type };
}

function hasSameFilters(left: IListingFilters, right: IListingFilters) {
  return left.type === right.type
    && left.price === right.price
    && left.inStock === right.inStock
    && serializeTagSearchParam(left.tags) === serializeTagSearchParam(right.tags);
}

function buildListingHref(basePath = '/products', params: URLSearchParams) {
  return params.size > 0 ? `${basePath}?${params}` : basePath;
}

function resolveProductsPageTitle(props: Pick<IProductsPageClientProps, 'filters' | 'headingTitle' | 'initialCollection' | 'initialSort'>) {
  if (props.headingTitle) return props.headingTitle;

  if (props.initialCollection) return formatCollectionLabel(props.initialCollection);

  // Trending is its own page only when nothing narrows it; a filtered listing keeps its own name.
  if (props.initialSort === 'trending' && !props.filters.type) return 'Trending Products';

  switch (props.filters.type) {
    case 'kuji':
      return 'Ichiban Kuji';
    case 'standard':
      return 'Anime Merchandise';
    default:
      return 'All Products';
  }
}

function resolveProductsListId(props: Pick<IProductsPageClientProps, 'filters' | 'initialCollection'>) {
  if (props.initialCollection) {
    return `collection_${props.initialCollection}`;
  }

  if (props.filters.type === 'kuji') {
    return 'catalog_kuji';
  }

  if (props.filters.type === 'standard') {
    return 'catalog_standard';
  }

  return 'catalog_all_products';
}

function getListingLayout(hasFilters: boolean) {
  return hasFilters
    ? { gridClassName: 'grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-10', hasFilters, imageSizes: FILTERED_PRODUCT_IMAGE_SIZES }
    : { gridClassName: undefined, hasFilters, imageSizes: DENSE_PRODUCT_IMAGE_SIZES };
}

// Backend default page size (popbox-studio-node DEFAULT_LIMIT) — a full page of tiles fills any viewport.
const LISTING_PAGE_SIZE = 20;

function readProductListPage(page: IProductListPage | null) {
  return {
    products: page?.items ?? [],
    totalCount: page?.totalCount,
    totalPages: getTotalPages(page?.totalCount, page?.pageSize),
  };
}

function formatProductCount(count: number) {
  return `${count} product${count === 1 ? '' : 's'}`;
}

function ProductsResults(props: IProductsResultsProps) {
  if (props.isInitialError) {
    return (
      <div className="rounded-[28px] border border-destructive/20 bg-destructive/5 py-20 text-center">
        <p className="font-medium text-destructive">We couldn’t load the products right now.</p>
        <Button type="button" variant="outline" className="mt-5 rounded-full px-6" onClick={props.onRetry}>
          Try Again
        </Button>
      </div>
    );
  }

  if (props.products.length === 0) {
    return (
      <div className="rounded-[28px] border border-dashed border-border bg-muted/30 px-6 py-20 text-center">
        <p className="text-lg text-muted-foreground">No products found matching your criteria.</p>
        {props.onClearFilters ? (
          <Button type="button" variant="outline" className="mt-5 rounded-full px-6" onClick={props.onClearFilters}>
            Clear filters
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <ProductGridDense
      products={props.products}
      priorityCount={3}
      list={{ id: props.listId, name: props.listName }}
      sizes={props.imageSizes}
    />
  );
}

function ProductsPagination(props: IProductsPaginationProps) {
  const items = getPaginationItems(props.currentPage, props.totalPages);
  const linkProps = (page: number) => ({
    href: props.buildPageHref(page),
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      props.onPageChange(page);
    },
  });

  return (
    <Pagination className="mt-14">
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious
            {...linkProps(props.currentPage - 1)}
            isDisabled={props.currentPage <= 1 || props.isRoutePending}
          />
        </PaginationItem>

        {items.map((item) => (
          item.type === 'ellipsis' ? (
            <PaginationItem key={`ellipsis-${item.position}`}>
              <PaginationLink {...linkProps(item.targetPage)} aria-label={`Go to page ${item.targetPage}`}>
                …
              </PaginationLink>
            </PaginationItem>
          ) : (
            <PaginationItem key={item.page} className={item.isCompactHidden ? 'hidden sm:block' : undefined}>
              <PaginationLink
                {...linkProps(item.page)}
                aria-label={`Page ${item.page}`}
                isActive={item.page === props.currentPage}
              >
                {item.page}
              </PaginationLink>
            </PaginationItem>
          )
        ))}

        <PaginationItem>
          <PaginationNext
            {...linkProps(props.currentPage + 1)}
            isDisabled={props.currentPage >= props.totalPages || props.isRoutePending}
          />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}

function ProductsListingSection(props: IProductsListingSectionProps) {
  return (
    <section className="min-w-0" aria-busy={props.isRoutePending}>
      {props.isInitialError || props.hasActiveFilters ? (
        <div className="mb-4 h-5" aria-live="polite">
          {props.isRoutePending ? (
            <Skeleton aria-hidden="true" className="h-4 w-24 rounded-full" />
          ) : (
            <p className="text-sm text-muted-foreground">
              {props.isInitialError
                ? 'Catalog unavailable'
                : formatProductCount(props.totalCount ?? props.products.length)}
            </p>
          )}
        </div>
      ) : null}

      {props.isRoutePending ? (
        <div className="space-y-4" role="status" aria-live="polite">
          <div className="inline-flex items-center gap-1">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <p className="text-sm font-medium text-muted-foreground">Updating...</p>
          </div>
          <ProductGridDenseSkeleton count={props.pendingSkeletonCount} className="px-0.5" />
        </div>
      ) : (
        <ProductsResults
          imageSizes={props.imageSizes}
          isInitialError={props.isInitialError}
          listId={props.listId}
          listName={props.listName}
          onClearFilters={props.onClearFilters}
          onRetry={props.onRetry}
          products={props.products}
        />
      )}

      {props.totalPages !== undefined && props.totalPages > 1 ? (
        <ProductsPagination
          buildPageHref={props.buildPageHref}
          currentPage={props.currentPage}
          isRoutePending={props.isRoutePending}
          onPageChange={props.onPageChange}
          totalPages={props.totalPages}
        />
      ) : null}
    </section>
  );
}

function ListingHeading(props: Pick<IProductsPageClientProps, 'initialCollection'> & { title: string; type?: productType }) {
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-[2.75rem]">
        {props.title}
      </h1>
      {props.type === 'kuji' && !props.initialCollection ? (
        <p className="mt-2 text-sm text-muted-foreground">
          New to Kuji?{' '}
          <Link href="/ichiban-kuji" className="font-medium text-foreground underline underline-offset-4">
            See how it works
          </Link>
        </p>
      ) : null}
    </div>
  );
}

export default function ProductsPageClient(props: IProductsPageClientProps) {
  const { hasTagFilter = true } = props;
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const filtersButtonRef = useRef<HTMLButtonElement | null>(null);
  const resultsRef = useStickyResults();
  const [isRoutePending, startRouteTransition] = useTransition();
  // Shows a choice at once, and returns to the address if the products can't load.
  const [filters, setOptimisticFilters] = useOptimistic(props.filters);
  const [draftFilters, setDraftFilters] = useState(props.filters);
  const { products, totalCount, totalPages } = readProductListPage(props.initialPage);
  const currentPage = props.initialPageNumber ?? 1;
  const pendingSkeletonCount = props.initialPage?.pageSize ?? LISTING_PAGE_SIZE;
  const hasActiveFilters = countFilters(filters) > 0;

  const applyFilters = (nextFilters: IListingFilters) => {
    const params = new URLSearchParams(searchParams.toString());
    setListingFilterParams(params, nextFilters);
    params.delete('page');

    // push, not replace: each filter change is a history step, so Back undoes it instead of leaving the listing.
    startRouteTransition(() => {
      setOptimisticFilters(nextFilters);
      router.push(buildListingHref(props.basePath, params), { scroll: false });
    });
  };

  const handleSortChange = (newSort: string | null) => {
    const normalizedSort = parseStorefrontProductSortParam(newSort ?? undefined);

    if (!normalizedSort) {
      return;
    }

    startRouteTransition(() => {
      router.push(getStorefrontSortHref({
        pathname,
        searchParams,
        sort: normalizedSort,
      }), { scroll: false });
    });
  };

  const handleDrawerOpenChange = (open: boolean) => {
    if (open) {
      setDraftFilters(filters);
    }

    setIsFiltersOpen(open);
  };

  const handleDrawerApply = () => {
    if (!hasSameFilters(draftFilters, filters)) {
      applyFilters(draftFilters);
    }

    setIsFiltersOpen(false);
  };

  function buildPageHref(page: number) {
    const params = new URLSearchParams(searchParams.toString());

    if (page > 1) {
      params.set('page', String(page));
    } else {
      params.delete('page');
    }

    return buildListingHref(props.basePath, params);
  }

  const handlePageChange = (page: number) => {
    if (page < 1 || page === currentPage) {
      return;
    }

    startRouteTransition(() => {
      router.push(buildPageHref(page));
    });
  };

  const isInitialError = props.initialPage === null;

  const sortItems = isFeaturedSortAvailable(pathname)
    ? PRODUCT_SORT_ITEMS
    : PRODUCT_SORT_ITEMS.filter((item) => item.value !== 'featured');
  const pageTitle = resolveProductsPageTitle(props);
  const filterSections = getFilterSections(props.filterOptions, props.filters, hasTagFilter);
  const layout = getListingLayout(
    filterSections.hasType
    || filterSections.hasStock
    || filterSections.priceRanges.length > 0
    || props.availableTags.length > 0
    || props.filters.tags.length > 0,
  );
  const listId = resolveProductsListId(props);

  return (
    <div className="container mx-auto w-full px-4 pt-4 pb-8 sm:px-6 sm:pt-6 lg:px-8">
      <Breadcrumbs items={props.breadcrumbs} className="mb-4" />
      <div className="mb-6 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
        <ListingHeading
          initialCollection={props.initialCollection}
          type={props.filters.type}
          title={pageTitle}
        />

        <div className="flex flex-wrap items-center gap-3">
          {layout.hasFilters ? (
            <FiltersButton
              appliedCount={countFilters(filters)}
              ref={filtersButtonRef}
              isOpen={isFiltersOpen}
              onClick={() => handleDrawerOpenChange(true)}
            />
          ) : null}
          <SortSelect
            id="products-sort-select"
            items={sortItems}
            label="Sort products"
            onChange={handleSortChange}
            value={props.initialSort}
          />
        </div>
      </div>

      <div className={layout.gridClassName}>
        {layout.hasFilters ? (
          // Scrolls with the page, with no inner scroll box, so every option is reachable by scrolling the page.
          <aside className="hidden lg:block">
            <ListingFilterPanel
              availableTags={props.availableTags}
              filters={filters}
              onChange={applyFilters}
              onClear={() => applyFilters(clearFilters(filters))}
              sections={filterSections}
              variant="sidebar"
            />
          </aside>
        ) : null}

        <div ref={resultsRef} className="min-w-0 lg:sticky lg:self-start">
          <ProductsListingSection
            buildPageHref={buildPageHref}
            currentPage={currentPage}
            hasActiveFilters={hasActiveFilters}
            imageSizes={layout.imageSizes}
            isInitialError={isInitialError}
            isRoutePending={isRoutePending}
            listId={listId}
            listName={pageTitle}
            onClearFilters={hasActiveFilters ? () => applyFilters(clearFilters(filters)) : undefined}
            onRetry={() => startRouteTransition(() => router.refresh())}
            onPageChange={handlePageChange}
            pendingSkeletonCount={pendingSkeletonCount}
            products={products}
            totalCount={totalCount}
            totalPages={totalPages}
          />
        </div>
      </div>

      <FilterDrawer
        canClear={countFilters(draftFilters) > 0}
        isOpen={isFiltersOpen}
        onApply={handleDrawerApply}
        onClear={() => setDraftFilters(clearFilters)}
        onOpenChange={handleDrawerOpenChange}
        triggerRef={filtersButtonRef}
      >
        <ListingFilterPanel
          availableTags={props.availableTags}
          filters={draftFilters}
          onChange={setDraftFilters}
          onClear={() => setDraftFilters(clearFilters)}
          sections={filterSections}
          variant="drawer"
        />
      </FilterDrawer>
    </div>
  );
}
