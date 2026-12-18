import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductGridDense } from '@/components/product/product-grid-dense';
import type { IProductCard } from '@/interfaces/product';
import { getPublicSearchResults, SEARCH_RESULTS_LIMIT } from '@/lib/api/public-storefront';
import {
  createPageMetadata,
  truncateMetaDescription,
} from '@/lib/seo';

type SearchResultsPageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function normalizeQuery(query: string | string[] | undefined) {
  if (Array.isArray(query)) {
    return query[0]?.trim() ?? '';
  }

  return query?.trim() ?? '';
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

export default async function SearchResultsPage(props: SearchResultsPageProps) {
  const searchParams = await props.searchParams;
  const query = normalizeQuery(searchParams.q);
  let products: IProductCard[] = [];
  let isError = false;

  if (query) {
    try {
      const searchResults = await getPublicSearchResults(query);
      products = searchResults.items;
    } catch {
      isError = true;
    }
  }

  // Search returns at most one page; at the cap there may be more matches than are shown.
  const isResultCapped = products.length >= SEARCH_RESULTS_LIMIT;
  const resultSummary = isResultCapped
    ? `Showing the ${products.length} best matches for “${query}”`
    : `${products.length} ${products.length === 1 ? 'result' : 'results'} for “${query}”`;

  return (
    <div className="container mx-auto px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Search Results</h1>
        {query && !isError ? (
          <p className="mt-2 text-muted-foreground" data-testid="search-results-summary">{resultSummary}</p>
        ) : null}
      </div>

      {!query ? (
        <div className="rounded-2xl border border-dashed border-border bg-muted/30 py-20 text-center">
          <p className="text-lg text-muted-foreground">Enter a search term to browse products.</p>
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-destructive/20 bg-destructive/5 py-20 text-center text-destructive">
          Failed to fetch search results.
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-20 text-center">
          <p className="text-lg text-muted-foreground">No matching products found.</p>
          <Link href="/products" className="mt-3 inline-block text-sm font-medium text-foreground underline underline-offset-4">
            Browse all products
          </Link>
        </div>
      ) : (
        <>
          <ProductGridDense
            products={products}
            priorityCount={6}
            list={{ id: 'search_results', name: 'Search results' }}
          />
          {isResultCapped ? (
            <p className="mt-10 text-center text-sm text-muted-foreground">
              Not seeing it? Try a more specific search, or{' '}
              <Link href="/products" className="font-medium text-foreground underline underline-offset-4">
                browse all products
              </Link>
              .
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
