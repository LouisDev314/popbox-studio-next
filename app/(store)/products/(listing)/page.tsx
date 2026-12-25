import type { Metadata } from 'next';
import ProductsPageClient from '../products-page-client';
import type { ITag } from '@/interfaces/product';
import { getPublicProductsPage, getPublicListingTags, isPastLastListingPage } from '@/lib/api/public-storefront';
import {
  formatCollectionLabel,
  getFirstParamValue,
  parsePageParam,
  parseProductSortParam,
  parseProductTypeParam,
  parseTagSearchParam,
  serializeTagSearchParam,
  storefrontProductSort,
} from '@/lib/storefront-product-filters';
import {
  buildBreadcrumbListJsonLd,
  buildListingPageTitle,
  buildProductItemListJsonLd,
  createPageMetadata,
  getProductsListingSeoState,
  serializeJsonLd,
  truncateMetaDescription,
} from '@/lib/seo';

type ProductsPageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata(props: ProductsPageProps): Promise<Metadata> {
  const searchParams = await props.searchParams;
  const seoState = getProductsListingSeoState(searchParams);
  const sort = parseProductSortParam(searchParams.sort);
  const collection = seoState.collection;
  const type = seoState.type;
  const noIndex = !seoState.shouldIndex || await isPastLastListingPage({ page: seoState.page, type });

  if (sort === 'trending' && !collection && !type) {
    return createPageMetadata({
      title: 'Trending products',
      description: truncateMetaDescription(
        'See what anime fans in Canada are buying now at PopBox Studio.',
        165,
      ),
      path: seoState.canonicalPath,
      noIndex,
    });
  }

  if (collection) {
    return createPageMetadata({
      title: `${formatCollectionLabel(collection)} collection`,
      description: truncateMetaDescription(
        `Browse products in the ${formatCollectionLabel(collection)} collection at PopBox Studio.`,
        165,
      ),
      path: seoState.canonicalPath,
      noIndex,
    });
  }

  if (type === 'kuji') {
    return createPageMetadata({
      title: buildListingPageTitle('Buy Ichiban Kuji Online in Canada', seoState.page),
      description:
        'Buy Ichiban Kuji tickets online in Canada. Every ticket wins a prize, and you can see what is left before you draw. Shipped from Calgary across Canada.',
      path: seoState.canonicalPath,
      noIndex,
    });
  }

  if (type === 'standard') {
    return createPageMetadata({
      title: buildListingPageTitle('Anime Merchandise in Canada', seoState.page),
      description:
        'Shop anime merchandise in Canada: plush, keychains, bag charms and mascots from Sanrio, Chiikawa, Honkai: Star Rail and more. Ships across Canada.',
      path: seoState.canonicalPath,
      noIndex,
    });
  }

  return createPageMetadata({
    title: buildListingPageTitle('All Anime Merch', seoState.page),
    description:
      'Shop all anime merch at PopBox Studio: Ichiban Kuji, plush, keychains and character goods from Sanrio, Chiikawa and more. Ships across Canada.',
    path: seoState.canonicalPath,
    noIndex,
  });
}

export default async function ProductsPage(props: ProductsPageProps) {
  const searchParams = await props.searchParams;
  const rawCollection = getFirstParamValue(searchParams.collection)?.trim();
  const page = parsePageParam(searchParams.page);
  const type = parseProductTypeParam(searchParams.type);
  const sort = parseProductSortParam(searchParams.sort);
  const storefrontSort: storefrontProductSort = sort ?? 'newest';
  const collection = rawCollection ? rawCollection : undefined;
  const seoState = getProductsListingSeoState(searchParams);
  const selectedTags = parseTagSearchParam(searchParams.tag);
  const serializedTags = serializeTagSearchParam(selectedTags);

  let initialPage = null;
  let availableTags: ITag[] = [];

  const [productsResult, tagsResult] = await Promise.allSettled([
    getPublicProductsPage({
      collection,
      page,
      sort,
      type,
      tag: serializedTags,
    }),
    getPublicListingTags({ collection, tag: serializedTags, type }),
  ]);

  if (productsResult.status === 'fulfilled') {
    initialPage = productsResult.value;
  }

  if (tagsResult.status === 'fulfilled') {
    availableTags = tagsResult.value;
  }

  const products = initialPage?.items ?? [];
  const listingLabel = type === 'kuji'
    ? 'Ichiban Kuji'
    : type === 'standard'
      ? 'Anime merchandise'
      : 'Products';
  const breadcrumbs = [
    { name: 'Home', path: '/' },
    { name: listingLabel, path: seoState.canonicalPath },
  ];
  const listingJsonLd = seoState.shouldIndex && products.length > 0
    ? [
      buildBreadcrumbListJsonLd(breadcrumbs),
      buildProductItemListJsonLd(products, seoState.canonicalPath),
    ]
    : null;

  return (
    <>
      {listingJsonLd ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(listingJsonLd) }}
        />
      ) : null}
      <ProductsPageClient
        availableTags={availableTags}
        breadcrumbs={breadcrumbs}
        initialCollection={collection}
        initialPage={initialPage}
        initialPageNumber={page}
        initialSort={storefrontSort}
        initialTags={selectedTags}
        initialType={type}
      />
    </>
  );
}
