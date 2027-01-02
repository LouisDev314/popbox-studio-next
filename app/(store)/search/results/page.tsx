import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductGridDense } from '@/components/product/product-grid-dense';
import { FILTERED_PRODUCT_IMAGE_SIZES } from '@/components/product/product-tile-dense';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import type { IProductCard, ISearchResultsPage } from '@/interfaces/product';
import {
  getPublicCollections,
  getPublicSearchResults,
  SEARCH_RESULTS_MAX_PAGE,
  SEARCH_RESULTS_PAGE_SIZE,
} from '@/lib/api/public-storefront';
import {
  createPageMetadata,
  truncateMetaDescription,
} from '@/lib/seo';
import { parsePageParam } from '@/lib/storefront-product-filters';
import {
  buildSearchHref,
  clearSearchFilters,
  countSearchFilters,
  type ISearchFilters,
  parseSearchFilters,
} from '@/lib/storefront-search-filters';
import { getPaginationItems, getTotalPages } from '@/utils/pagination';
import { getSearchQueryState, SEARCH_QUERY_TOO_SHORT_MESSAGE, type TSearchQueryState } from '@/utils/search';
import { SearchResultsListing } from './search-results-listing';

type SearchResultsPageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function normalizeQuery(query: string | string[] | undefined) {
  if (Array.isArray(query)) {
    return query[0]?.trim() ?? '';
  }

  return query?.trim() ?? '';
}

function formatResultCount(count: number) {
  return `${count} ${count === 1 ? 'result' : 'results'}`;
}

function SearchPagination(props: { currentPage: number; filters: ISearchFilters; query: string; totalPages: number }) {
  const items = getPaginationItems(props.currentPage, props.totalPages);
  const hrefFor = (page: number) => buildSearchHref(props.query, props.filters, page);

  return (
    <Pagination className="mt-14">
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious href={hrefFor(props.currentPage - 1)} isDisabled={props.currentPage <= 1} />
        </PaginationItem>

        {items.map((item) => (
          item.type === 'ellipsis' ? (
            <PaginationItem key={`ellipsis-${item.position}`}>
              <PaginationLink href={hrefFor(item.targetPage)} aria-label={`Go to page ${item.targetPage}`}>
                …
              </PaginationLink>
            </PaginationItem>
          ) : (
            <PaginationItem key={item.page} className={item.isCompactHidden ? 'hidden sm:block' : undefined}>
              <PaginationLink
                href={hrefFor(item.page)}
                aria-label={`Page ${item.page}`}
                isActive={item.page === props.currentPage}
              >
                {item.page}
              </PaginationLink>
            </PaginationItem>
          )
        ))}

        <PaginationItem>
          <PaginationNext href={hrefFor(props.currentPage + 1)} isDisabled={props.currentPage >= props.totalPages} />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}

export async function generateMetadata(
  props: SearchResultsPageProps,
): Promise<Metadata> {
  const searchParams = await props.searchParams;
  const query = normalizeQuery(searchParams.q);

  return createPageMetadata({
    title: query ? `Search results for "${query}"` : 'Search results',
    description: truncateMetaDescription(
      query
        ? `Search results for "${query}" across PopBox Studio anime merchandise, anime collectibles, figures, plushies, cards, and Ichiban Kuji.`
        : 'Browse search results across PopBox Studio anime merchandise and anime collectibles.',
      165,
    ),
    path: '/search/results',
    noIndex: true,
  });
}

interface ISearchView {
  /** Collections to suggest when nothing matched, so a dead end still has somewhere to go. */
  suggestedCollections: Array<{ href: string; name: string }>;
  currentPage: number;
  filters: ISearchFilters;
  isError: boolean;
  products: IProductCard[];
  query: string;
  queryState: TSearchQueryState;
  requestedPage: number;
  totalCount: number;
  totalPages: number;
}

function readSearchView(
  query: string,
  filters: ISearchFilters,
  requestedPage: number,
  results: ISearchResultsPage | null,
  isError: boolean,
  suggestedCollections: ISearchView['suggestedCollections'] = [],
): ISearchView {
  const products = results?.items ?? [];
  // An API without paging reports no total; the items it sent are then the whole answer.
  const totalCount = results?.totalCount ?? products.length;
  const totalPages = Math.min(
    getTotalPages(totalCount, results?.pageSize ?? SEARCH_RESULTS_PAGE_SIZE) ?? 1,
    SEARCH_RESULTS_MAX_PAGE,
  );

  return {
    currentPage: Math.min(results?.page ?? requestedPage, totalPages),
    filters,
    isError,
    products,
    query,
    queryState: getSearchQueryState(query),
    requestedPage,
    suggestedCollections,
    totalCount,
    totalPages,
  };
}

function formatSearchSummary(view: ISearchView) {
  const summary = `${formatResultCount(view.totalCount)} for “${view.query}”`;

  return view.totalPages > 1 ? `${summary} · Page ${view.currentPage} of ${view.totalPages}` : summary;
}

const emptyStateClassName = 'rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-20 text-center';
const textLinkClassName = 'text-foreground underline underline-offset-4';

function SearchResultsBody(props: { view: ISearchView }) {
  const view = props.view;

  if (view.queryState === 'empty') {
    return (
      <div className={emptyStateClassName}>
        <p className="text-lg text-muted-foreground">Enter a search term to browse products.</p>
      </div>
    );
  }

  if (view.queryState === 'too_short') {
    return (
      <div className={emptyStateClassName}>
        <p className="text-lg text-muted-foreground">{SEARCH_QUERY_TOO_SHORT_MESSAGE}</p>
        <Link href="/search" className={`mt-3 inline-block text-sm font-medium ${textLinkClassName}`}>
          Search again
        </Link>
      </div>
    );
  }

  if (view.isError) {
    return (
      <div className={emptyStateClassName} role="alert">
        <p className="text-lg text-foreground">Search isn’t available right now.</p>
        <p className="mt-2 text-muted-foreground">Please try again in a moment.</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm font-medium">
          <Link href={buildSearchHref(view.query, view.filters, view.requestedPage)} className={textLinkClassName}>
            Try again
          </Link>
          <Link href="/products" className={textLinkClassName}>
            Browse all products
          </Link>
        </div>
      </div>
    );
  }

  if (view.products.length === 0) {
    if (view.totalCount === 0 && countSearchFilters(view.filters) > 0) {
      return (
        <div className={emptyStateClassName}>
          <p className="text-lg text-foreground">No products match “{view.query}” with these filters.</p>
          <Link
            href={buildSearchHref(view.query, clearSearchFilters(view.filters))}
            className={`mt-3 inline-block text-sm font-medium ${textLinkClassName}`}
          >
            Clear filters
          </Link>
        </div>
      );
    }

    // A page past the end still has matches on earlier pages.
    return view.totalCount > 0 ? (
      <div className={emptyStateClassName}>
        <p className="text-lg text-muted-foreground">There are no more results for “{view.query}”.</p>
        <Link href={buildSearchHref(view.query, view.filters)} className={`mt-3 inline-block text-sm font-medium ${textLinkClassName}`}>
          Back to the first page
        </Link>
      </div>
    ) : (
      <div className={emptyStateClassName}>
        <p className="text-lg text-foreground">No products match “{view.query}”.</p>
        <p className="mt-2 text-muted-foreground">Try a shorter word or a series name, or start from one of these.</p>
        {view.suggestedCollections.length > 0 ? (
          <ul className="mx-auto mt-5 flex max-w-xl flex-wrap justify-center gap-2" aria-label="Popular collections">
            {view.suggestedCollections.map((collection) => (
              <li key={collection.href}>
                <Link
                  href={collection.href}
                  className="inline-flex min-h-10 items-center rounded-full border border-border/70 bg-background px-4 text-sm font-medium text-foreground transition-colors hover:border-primary/30 hover:bg-primary/5"
                >
                  {collection.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm font-medium">
          <Link href="/products" className={textLinkClassName}>
            Browse all products
          </Link>
          <Link href={`/contact?series=${encodeURIComponent(view.query)}`} className={textLinkClassName}>
            Request this series
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <ProductGridDense
        products={view.products}
        priorityCount={view.currentPage === 1 ? 3 : 0}
        list={{ id: 'search_results', name: 'Search results' }}
        sizes={FILTERED_PRODUCT_IMAGE_SIZES}
      />
      {view.totalPages > 1 ? (
        <SearchPagination
          currentPage={view.currentPage}
          filters={view.filters}
          query={view.query}
          totalPages={view.totalPages}
        />
      ) : null}
    </>
  );
}

export default async function SearchResultsPage(props: SearchResultsPageProps) {
  const searchParams = await props.searchParams;
  const query = normalizeQuery(searchParams.q);
  const filters = parseSearchFilters(searchParams);
  const requestedPage = Math.min(parsePageParam(searchParams.page) ?? 1, SEARCH_RESULTS_MAX_PAGE);
  let results: ISearchResultsPage | null = null;
  let isError = false;

  if (getSearchQueryState(query) === 'ready') {
    try {
      results = await getPublicSearchResults(query, requestedPage, filters);
    } catch {
      isError = true;
    }
  }

  let suggestedCollections: ISearchView['suggestedCollections'] = [];

  if (results && (results.totalCount ?? results.items.length) === 0 && countSearchFilters(filters) === 0) {
    try {
      suggestedCollections = (await getPublicCollections())
        .filter((collection) => collection.slug !== 'featured')
        .slice(0, 4)
        .map((collection) => ({ href: `/collections/${encodeURIComponent(collection.slug)}`, name: collection.name }));
    } catch {
      // Suggestions are a bonus; the links below still give a way forward.
    }
  }

  const view = readSearchView(query, filters, requestedPage, results, isError, suggestedCollections);

  const heading = (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Search Results</h1>
      {view.queryState === 'ready' && !isError ? (
        <p className="mt-2 text-muted-foreground" aria-live="polite" data-testid="search-results-summary">
          {formatSearchSummary(view)}
        </p>
      ) : null}
    </div>
  );
  // A search that finds nothing by itself has nothing to sort or filter.
  const tagFacets = view.totalCount > 0 || countSearchFilters(filters) > 0 ? results?.tagFacets : undefined;

  return (
    <div className="container mx-auto px-4 py-12 sm:px-6 lg:px-8">
      {tagFacets ? (
        <SearchResultsListing
          availableTags={tagFacets}
          filters={filters}
          heading={heading}
          query={query}
          skeletonCount={SEARCH_RESULTS_PAGE_SIZE}
        >
          <SearchResultsBody view={view} />
        </SearchResultsListing>
      ) : (
        <>
          <div className="mb-8">{heading}</div>
          <SearchResultsBody view={view} />
        </>
      )}
    </div>
  );
}
