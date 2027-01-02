import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { captureException } from '@sentry/nextjs';
import ProductsPageClient from '../../products/products-page-client';
import { Button } from '@/components/ui/button';
import type { ITag } from '@/interfaces/product';
import { findPublicCollectionPage, isThinCollectionPage } from '@/lib/api/public-collection-pages';
import {
  getPublicApiErrorStatus,
  getPublicFilterOptions,
  getPublicListingTags,
  getPublicProductsPage,
  isPastLastListingPage,
} from '@/lib/api/public-storefront';
import { buildCollectionPagePath, type TCollectionPage } from '@/lib/collection-pages';
import { type IListingFilters, parseListingFilters, toPriceStockApiParams } from '@/lib/storefront-listing-filters';
import {
  parsePageParam,
  parseProductSortParam,
  serializeTagSearchParam,
  storefrontProductSort,
} from '@/lib/storefront-product-filters';
import {
  buildBreadcrumbListJsonLd,
  buildListingPageTitle,
  buildProductItemListJsonLd,
  createPageMetadata,
  getCollectionListingSeoState,
  getCollectionPageTitle,
  serializeJsonLd,
  truncateMetaDescription,
} from '@/lib/seo';

type CollectionSlugPageProps = {
  params: Promise<{
    slug: string;
  }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function getCollectionRetryHref(slug: string, searchParams: Awaited<CollectionSlugPageProps['searchParams']>) {
  const retrySearchParams = new URLSearchParams();

  for (const [key, values] of Object.entries(searchParams)) {
    for (const value of typeof values === 'string' ? [values] : values ?? []) {
      retrySearchParams.append(key, value);
    }
  }

  return `${buildCollectionPagePath(slug)}${retrySearchParams.size > 0 ? `?${retrySearchParams}` : ''}`;
}

function getProductFilter(collectionPage: TCollectionPage) {
  return collectionPage.kind === 'tag' ? { tag: collectionPage.slug } : { collection: collectionPage.slug };
}

export async function generateMetadata(props: CollectionSlugPageProps): Promise<Metadata> {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const seoState = getCollectionListingSeoState(params.slug, searchParams);
  let collectionPage: TCollectionPage | null;

  try {
    collectionPage = await findPublicCollectionPage(params.slug);
  } catch {
    return createPageMetadata({
      title: 'Collections',
      description: 'Browse collector-focused anime merchandise and collections at PopBox Studio.',
      path: seoState.canonicalPath,
      noIndex: true,
    });
  }

  if (!collectionPage) {
    notFound();
  }

  return createPageMetadata({
    title: buildListingPageTitle(getCollectionPageTitle(collectionPage), seoState.page),
    description: truncateMetaDescription(
      collectionPage.description
      || `Shop ${collectionPage.name} merch at PopBox Studio, an online anime store in Canada. Ships across Canada.`,
    ),
    path: seoState.canonicalPath,
    noIndex: !seoState.shouldIndex
      || isThinCollectionPage(collectionPage)
      || await isPastLastListingPage({ ...getProductFilter(collectionPage), page: seoState.page }),
  });
}

export default async function CollectionSlugPage(props: CollectionSlugPageProps) {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const page = parsePageParam(searchParams.page);
  const sort = parseProductSortParam(searchParams.sort);
  const seoState = getCollectionListingSeoState(params.slug, searchParams);

  let collectionPage: TCollectionPage | null;

  try {
    collectionPage = await findPublicCollectionPage(params.slug);
  } catch (error) {
    captureException(error, {
      tags: {
        operation: 'storefront.collections',
        upstream_status: String(getPublicApiErrorStatus(error) ?? 'unknown'),
      },
    });
    return (
      <div className="container mx-auto flex min-h-[60vh] flex-col items-center justify-center px-4 py-16 text-center">
        <h1 className="text-3xl font-bold text-foreground">Collection temporarily unavailable</h1>
        <p className="mt-4 max-w-lg text-muted-foreground">
          We couldn’t load this collection right now. Please try again in a moment.
        </p>
        <div className="mt-8 flex flex-col gap-4 sm:flex-row">
          <Button asChild className="rounded-full">
            <a href={getCollectionRetryHref(params.slug, searchParams)}>Try Again</a>
          </Button>
          <Button asChild variant="outline" className="rounded-full">
            <Link href="/products">Browse Products</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!collectionPage) {
    notFound();
  }

  // Ticking another tag widens a listing, so a tag's own page offers none: they would add other products.
  const hasTagFilter = collectionPage.kind === 'collection';
  const requestedFilters = parseListingFilters(searchParams);
  const filters: IListingFilters = hasTagFilter ? requestedFilters : { ...requestedFilters, tags: [] };
  const listingFilters = {
    tag: serializeTagSearchParam(filters.tags),
    type: filters.type,
    ...toPriceStockApiParams(filters),
    ...getProductFilter(collectionPage),
  };
  const storefrontSort: storefrontProductSort = collectionPage.slug === 'featured'
    ? sort ?? 'featured'
    : sort ?? 'newest';
  let initialPage = null;
  let availableTags: ITag[] = [];

  const [productsResult, tagsResult, optionsResult] = await Promise.allSettled([
    // Only Featured has its own order. Every other page is sorted the way its menu says.
    getPublicProductsPage({ ...listingFilters, page, sort: storefrontSort === 'featured' ? undefined : storefrontSort }),
    hasTagFilter ? getPublicListingTags(listingFilters) : [],
    getPublicFilterOptions({ ...getProductFilter(collectionPage), type: filters.type }),
  ]);

  if (productsResult.status === 'fulfilled') {
    initialPage = productsResult.value;
  }

  if (tagsResult.status === 'fulfilled') {
    availableTags = tagsResult.value;
  }

  const products = initialPage?.items ?? [];
  const breadcrumbs = [
    { name: 'Home', path: '/' },
    { name: 'Collections', path: '/collections' },
    { name: collectionPage.name, path: seoState.canonicalPath },
  ];
  const collectionJsonLd = seoState.shouldIndex && products.length > 0
    ? [
      buildBreadcrumbListJsonLd(breadcrumbs),
      buildProductItemListJsonLd(products, seoState.canonicalPath),
    ]
    : null;

  return (
    <>
      {collectionJsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(collectionJsonLd) }}
        />
      ) : null}
      <ProductsPageClient
        availableTags={availableTags}
        basePath={buildCollectionPagePath(collectionPage.slug)}
        breadcrumbs={breadcrumbs}
        filterOptions={optionsResult.status === 'fulfilled' ? optionsResult.value : null}
        filters={filters}
        hasTagFilter={hasTagFilter}
        headingTitle={collectionPage.name}
        initialCollection={collectionPage.slug}
        initialPage={initialPage}
        initialPageNumber={page}
        initialSort={storefrontSort}
      />
    </>
  );
}
