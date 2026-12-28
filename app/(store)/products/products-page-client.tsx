'use client';

import { type MouseEvent, useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { IProductListPage, ITag, productType } from '@/interfaces/product';
import { getStorefrontSortHref, isFeaturedSortAvailable } from '@/components/layout/store-navigation';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { ProductGridDense, ProductGridDenseSkeleton } from '@/components/product/product-grid-dense';
import { DENSE_PRODUCT_IMAGE_SIZES, FILTERED_PRODUCT_IMAGE_SIZES } from '@/components/product/product-tile-dense';
import { FilterPanelContent } from '@/components/product/filter-panel-content';
import { ProductFilterSidebar } from '@/components/product/product-filter-sidebar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, SlidersHorizontal } from 'lucide-react';
import { Drawer, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  formatCollectionLabel,
  normalizeTagSlug,
  parseProductTypeParam,
  parseStorefrontProductSortParam,
  PRODUCT_SORT_ITEMS,
  serializeTagSearchParam,
  storefrontProductSort,
} from '@/lib/storefront-product-filters';
import type { TBreadcrumbItem } from '@/lib/seo';
import { cn } from '@/lib/utils';
import { getPaginationItems, getTotalPages } from '@/utils/pagination';

// Clears the fixed header, with a promo banner showing.
const RESULTS_TOP_PX = 128;
const RESULTS_BOTTOM_GAP_PX = 24;

interface IProductsPageClientProps {
  availableTags: ITag[];
  basePath?: string;
  breadcrumbs: TBreadcrumbItem[];
  /** False for a listing that filters can't narrow, such as one character's page. */
  hasFilters?: boolean;
  headingTitle?: string;
  initialCollection?: string;
  initialPage: IProductListPage | null;
  initialPageNumber?: number;
  initialSort: storefrontProductSort;
  initialTags: string[];
  initialType?: productType;
  intro?: string | null;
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

interface IDesktopOptimisticFilters {
  baseServerTagKey: string;
  baseServerType?: productType;
  tags: string[];
  type?: productType;
}

function resolveProductsPageTitle(props: Pick<IProductsPageClientProps, 'headingTitle' | 'initialCollection' | 'initialSort' | 'initialType'>) {
  if (props.headingTitle) return props.headingTitle;

  if (props.initialCollection) return formatCollectionLabel(props.initialCollection);

  // Trending is its own page only when nothing narrows it; a filtered listing keeps its own name.
  if (props.initialSort === 'trending' && !props.initialType) return 'Trending Products';

  switch (props.initialType) {
    case 'kuji':
      return 'Ichiban Kuji';
    case 'standard':
      return 'Anime Merchandise';
    default:
      return 'All Products';
  }
}

function resolveProductsListId(props: Pick<IProductsPageClientProps, 'initialCollection' | 'initialType'>) {
  if (props.initialCollection) {
    return `collection_${props.initialCollection}`;
  }

  if (props.initialType === 'kuji') {
    return 'catalog_kuji';
  }

  if (props.initialType === 'standard') {
    return 'catalog_standard';
  }

  return 'catalog_all_products';
}

function getListingLayout(hasFilters = true) {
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

function ListingHeading(props: Pick<IProductsPageClientProps, 'initialCollection' | 'initialType' | 'intro'> & { title: string }) {
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-[2.75rem]">
        {props.title}
      </h1>
      {props.intro ? (
        <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">{props.intro}</p>
      ) : null}
      {props.initialType === 'kuji' && !props.initialCollection ? (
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
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const filtersButtonRef = useRef<HTMLButtonElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const [isDesktopFilterDrawer, setIsDesktopFilterDrawer] = useState(false);
  const [isRoutePending, startRouteTransition] = useTransition();
  const [desktopOptimisticFilters, setDesktopOptimisticFilters] = useState<IDesktopOptimisticFilters | null>(null);
  const [draftType, setDraftType] = useState<productType | undefined>(props.initialType);
  const [draftTags, setDraftTags] = useState<string[]>(props.initialTags);
  const serializedSelectedTags = serializeTagSearchParam(props.initialTags) ?? '';
  const serializedDraftTags = serializeTagSearchParam(draftTags);
  const shouldUseDesktopOptimisticFilters = desktopOptimisticFilters !== null
    && desktopOptimisticFilters.baseServerTagKey === serializedSelectedTags
    && desktopOptimisticFilters.baseServerType === props.initialType;
  const optimisticDesktopTags = shouldUseDesktopOptimisticFilters
    ? desktopOptimisticFilters.tags
    : props.initialTags;
  const optimisticDesktopType = shouldUseDesktopOptimisticFilters
    ? desktopOptimisticFilters.type
    : props.initialType;
  const appliedFilterCount = props.initialTags.length;
  const hasDraftFilters = draftTags.length > 0;
  const hasDraftChanges = draftType !== props.initialType || serializedDraftTags !== serializedSelectedTags;
  const { products, totalCount, totalPages } = readProductListPage(props.initialPage);
  const currentPage = props.initialPageNumber ?? 1;
  const pendingSkeletonCount = props.initialPage?.pageSize ?? LISTING_PAGE_SIZE;
  const hasActiveFilters = optimisticDesktopTags.length > 0;

  // The filter list can be far taller than the results, so short results follow it down the page.
  // Results taller than the screen stop at their last row, so every row can still be scrolled to.
  useEffect(() => {
    const results = resultsRef.current;

    if (!results) {
      return;
    }

    const placeResults = () => {
      const lowestTop = window.innerHeight - results.offsetHeight - RESULTS_BOTTOM_GAP_PX;
      results.style.top = `${Math.min(RESULTS_TOP_PX, lowestTop)}px`;
    };
    const observer = new ResizeObserver(placeResults);
    observer.observe(results);
    window.addEventListener('resize', placeResults);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', placeResults);
    };
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 640px)');
    const syncDrawerMode = () => {
      setIsDesktopFilterDrawer(mediaQuery.matches);
    };

    syncDrawerMode();
    mediaQuery.addEventListener('change', syncDrawerMode);

    return () => {
      mediaQuery.removeEventListener('change', syncDrawerMode);
    };
  }, []);

  const syncDraftFilters = () => {
    setDraftType(props.initialType);
    setDraftTags(props.initialTags);
  };

  const handleSearchParamReplace = (mutator: (params: URLSearchParams) => void) => {
    const params = new URLSearchParams(searchParams.toString());
    mutator(params);
    params.delete('page');

    const nextQueryString = params.toString();
    const nextUrl = nextQueryString
      ? `${props.basePath ?? '/products'}?${nextQueryString}`
      : (props.basePath ?? '/products');

    // push, not replace: each filter change is a history step, so Back undoes it instead of leaving the listing.
    startRouteTransition(() => {
      router.push(nextUrl, { scroll: false });
    });
  };

  const handleDesktopFilterReplace = (
    nextType: productType | undefined,
    nextTags: string[],
  ) => {
    setDesktopOptimisticFilters({
      baseServerTagKey: serializedSelectedTags,
      baseServerType: props.initialType,
      tags: nextTags,
      type: nextType,
    });

    handleSearchParamReplace((params) => {
      setFilterParams(params, nextType, nextTags);
    });
  };

  const setFilterParams = (
    params: URLSearchParams,
    nextType: productType | undefined,
    nextTags: string[],
  ) => {
    if (nextType) {
      params.set('type', nextType);
    } else {
      params.delete('type');
    }

    const serializedTags = serializeTagSearchParam(nextTags);

    if (serializedTags) {
      params.set('tag', serializedTags);
    } else {
      params.delete('tag');
    }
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

  const handleTypeChange = (newType: string | null) => {
    const nextType = parseProductTypeParam(newType ?? undefined);

    handleDesktopFilterReplace(nextType, optimisticDesktopTags);
  };

  const handleTagToggle = (tagSlug: string) => {
    const normalizedTagSlug = normalizeTagSlug(tagSlug);
    const nextTags = optimisticDesktopTags.includes(normalizedTagSlug)
      ? optimisticDesktopTags.filter((value) => value !== normalizedTagSlug)
      : [...optimisticDesktopTags, normalizedTagSlug];

    handleDesktopFilterReplace(optimisticDesktopType, nextTags);
  };

  const handleClearAllFilters = () => {
    handleDesktopFilterReplace(optimisticDesktopType, []);
  };

  const handleDraftTypeChange = (newType: string | null) => {
    setDraftType(parseProductTypeParam(newType ?? undefined));
  };

  const handleDraftTagToggle = (tagSlug: string) => {
    const normalizedTagSlug = normalizeTagSlug(tagSlug);

    setDraftTags((currentTags) => (
      currentTags.includes(normalizedTagSlug)
        ? currentTags.filter((value) => value !== normalizedTagSlug)
        : [...currentTags, normalizedTagSlug]
    ));
  };

  const handleOpenFilters = () => {
    syncDraftFilters();
    setIsFiltersOpen(true);
  };

  const handleMobileApply = () => {
    if (hasDraftChanges) {
      handleSearchParamReplace((params) => {
        setFilterParams(params, draftType, draftTags);
      });
    }
    setIsFiltersOpen(false);
  };

  const handleMobileClear = () => {
    setDraftTags([]);
  };

  function buildPageHref(page: number) {
    const params = new URLSearchParams(searchParams.toString());

    if (page > 1) {
      params.set('page', String(page));
    } else {
      params.delete('page');
    }

    const nextQueryString = params.toString();
    return nextQueryString
      ? `${props.basePath ?? '/products'}?${nextQueryString}`
      : (props.basePath ?? '/products');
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
  const selectedSortLabel =
    sortItems.find((item) => item.value === props.initialSort)?.label ?? sortItems[0].label;
  const pageTitle = resolveProductsPageTitle(props);
  const layout = getListingLayout(props.hasFilters);
  const listId = resolveProductsListId(props);
  const toolbarControlClassName =
    'h-11 rounded-full border-border/70 bg-background/95 px-4 text-sm font-medium text-foreground shadow-[0_10px_30px_-20px_rgba(15,23,42,0.35)]';

  return (
    <div className="container mx-auto w-full px-4 pt-4 pb-8 sm:px-6 sm:pt-6 lg:px-8">
      <Breadcrumbs items={props.breadcrumbs} className="mb-4" />
      <div className="mb-6 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
        <ListingHeading
          initialCollection={props.initialCollection}
          initialType={props.initialType}
          intro={props.intro}
          title={pageTitle}
        />

        <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
          {layout.hasFilters ? (
            <Button
              type="button"
              variant="outline"
              className={cn('lg:hidden', toolbarControlClassName)}
              aria-haspopup="dialog"
              ref={filtersButtonRef}
              aria-expanded={isFiltersOpen}
              onClick={handleOpenFilters}
            >
              <SlidersHorizontal className="mr-2 h-4 w-4" />
              Filters
              {appliedFilterCount > 0 ? (
                <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-foreground">
                  {appliedFilterCount}
                </span>
              ) : null}
            </Button>
          ) : null}
          <Select
            id="products-sort-select"
            value={props.initialSort}
            onValueChange={handleSortChange}
            modal={false}
          >
            <SelectTrigger
              className={cn(
                'min-w-[min(11.25rem,100%)] min-h-11 w-fit max-w-full justify-between gap-2 pl-4 pr-3.5',
                toolbarControlClassName,
                'hover:bg-accent/55',
              )}
              aria-label="Sort products"
            >
              <SelectValue className="pl-0 font-medium text-foreground">{selectedSortLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent className="min-w-45 w-fit max-w-full p-1 rounded-2xl" alignItemWithTrigger={false}>
              <SelectGroup>
                {sortItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className={layout.gridClassName}>
        {layout.hasFilters ? (
          <div className="hidden lg:block">
            <ProductFilterSidebar
              availableTags={props.availableTags}
              selectedTags={optimisticDesktopTags}
              selectedType={optimisticDesktopType}
              onClearAll={handleClearAllFilters}
              onTagToggle={handleTagToggle}
              onTypeChange={handleTypeChange}
            />
          </div>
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
            onClearFilters={hasActiveFilters ? handleClearAllFilters : undefined}
            onRetry={() => startRouteTransition(() => router.refresh())}
            onPageChange={handlePageChange}
            pendingSkeletonCount={pendingSkeletonCount}
            products={products}
            totalCount={totalCount}
            totalPages={totalPages}
          />
        </div>
      </div>

      <Drawer
        open={isFiltersOpen}
        direction={isDesktopFilterDrawer ? 'left' : 'bottom'}
        onOpenChange={(open) => {
          if (open) {
            syncDraftFilters();
          }

          setIsFiltersOpen(open);
        }}
      >
        <DrawerContent
          // The title says it all; without this the dialog library asks for a description.
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            filtersButtonRef.current?.focus();
          }}
          className={cn(
            'flex flex-col overflow-hidden overscroll-none bg-background p-0',
            isDesktopFilterDrawer
              ? 'h-[100svh] w-[88vw] max-w-sm rounded-none border-r border-border/70 shadow-[20px_0_48px_-30px_rgba(15,23,42,0.35)]'
              : 'h-[100svh] w-full rounded-t-[32px] border-t border-border/70 shadow-[0_-18px_50px_-34px_rgba(15,23,42,0.28)]',
          )}
        >
          <DrawerHeader className="border-b border-border/70 px-4 py-4 text-left sm:px-5">
            <DrawerTitle className="text-xl font-semibold tracking-tight">Filters</DrawerTitle>
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5">
            <FilterPanelContent
              availableTags={props.availableTags}
              selectedTags={draftTags}
              selectedType={draftType}
              onClearAll={handleMobileClear}
              onTagToggle={handleDraftTagToggle}
              onTypeChange={handleDraftTypeChange}
              variant="drawer"
            />
          </div>
          <DrawerFooter
            className="border-t border-border/70 bg-background/98 px-4 py-4 supports-backdrop-filter:backdrop-blur sm:px-5"
            style={{
              paddingBottom: isDesktopFilterDrawer
                ? '1rem'
                : 'max(env(safe-area-inset-bottom, 0px), 1rem)',
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <Button
                type="button"
                variant="outline"
                className="h-12 rounded-full"
                disabled={!hasDraftFilters}
                onClick={handleMobileClear}
              >
                Clear
              </Button>
              <Button
                type="button"
                className="h-12 rounded-full"
                onClick={handleMobileApply}
              >
                Apply
              </Button>
            </div>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
