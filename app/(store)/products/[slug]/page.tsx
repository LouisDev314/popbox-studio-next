import { type ReactNode, Suspense } from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { ProductInventoryStatus } from '@/components/product/product-inventory-status';
import { KujiPrizesView } from '@/components/product/kuji-prizes-view';
import { ProductActions } from '@/components/product/product-actions';
import { BackInStockAlert } from '@/components/product/back-in-stock-alert';
import { ProductAssurance } from '@/components/product/product-assurance';
import { StandardProductPurchasePanel } from '@/components/product/standard-product-purchase-panel';
import { ProductGallery } from '@/components/product/product-gallery';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { CollectionPageLinks } from '@/components/storefront/collection-page-links';
import {
  ProductRecommendations,
  ProductRecommendationsFallback,
} from '@/components/product/product-recommendations';
import { type IProduct } from '@/interfaces/product';
import { getPublicTagPageGroups } from '@/lib/api/public-collection-pages';
import {
  getPublicEmailAlertsEnabled,
  getPublicProductBySlug,
  getPublicProductRecommendations,
  getPublicShippingSettings,
  isPublicApiNotFoundError,
} from '@/lib/api/public-storefront';
import { formatPrice } from '@/lib/utils';
import {
  buildBreadcrumbListJsonLd,
  buildProductJsonLd,
  buildProductMetaDescription,
  buildProductPageTitle,
  createPageMetadata,
  serializeJsonLd,
} from '@/lib/seo';
import {
  buildSeoProductImageUrl,
  resolvePrimarySeoProductImage,
} from '@/lib/seo-product-images';
import { getProductImageAltText } from '@/utils/product-images';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { ProductViewTracker } from '@/components/analytics/ecommerce-trackers';

type ProductDetailPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata(
  props: ProductDetailPageProps,
): Promise<Metadata> {
  const params = await props.params;
  const path = `/products/${encodeURIComponent(params.slug)}`;
  let product: IProduct | null = null;

  try {
    product = await getPublicProductBySlug(params.slug);
  } catch (error) {
    if (!isPublicApiNotFoundError(error)) {
      return createPageMetadata({
        title: 'Product unavailable',
        description: 'The requested product is temporarily unavailable.',
        path,
        noIndex: true,
      });
    }
  }

  if (!product) {
    notFound();
  }

  const primaryImage = resolvePrimarySeoProductImage(product.images);
  const primaryImageRecord = product.images.find(
    (image) => buildSeoProductImageUrl(image.storageKey) === primaryImage,
  );

  return createPageMetadata({
    absoluteTitle: buildProductPageTitle(product.name),
    description: buildProductMetaDescription(product),
    path,
    openGraphImages: primaryImage
      ? [
        {
          url: primaryImage,
          alt: getProductImageAltText(product.name, primaryImageRecord?.altText),
        },
      ]
      : undefined,
  });
}

/** The character, series and brand pages this product is on. */
async function getProductTagPages(product: IProduct) {
  const groups = await getPublicTagPageGroups().catch(() => null);
  const tagSlugs = new Set(product.tags.map((tag) => tag.slug));

  return groups
    ? [...groups.characters, ...groups.series, ...groups.brands].filter((page) => tagSlugs.has(page.slug))
    : [];
}

function ProductUnavailableState() {
  return (
    <div className="container mx-auto px-4 py-24 text-center sm:px-6 lg:px-8">
      <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-border/70 bg-card px-8 py-14 shadow-sm">
        <h1 className="text-3xl font-bold text-destructive">Failed to load product</h1>
        <p className="mt-3 text-base text-muted-foreground">
          The requested product is temporarily unavailable. Please try again shortly.
        </p>
        <Button asChild className="mt-8 rounded-full px-6">
          <Link href="/products">Back to products</Link>
        </Button>
      </div>
    </div>
  );
}

export default async function ProductDetailPage(props: ProductDetailPageProps) {
  const params = await props.params;
  let product: IProduct;

  try {
    product = await getPublicProductBySlug(params.slug);
  } catch (error) {
    if (isPublicApiNotFoundError(error)) {
      notFound();
    }

    return (
      <ProductUnavailableState />
    );
  }

  const productPath = `/products/${product.slug}`;
  const productDescription = product.description?.trim() || 'No description available.';
  // Reuse the request-memoized read in the Suspense child while shipping loads.
  void getPublicProductRecommendations(product.slug).catch(() => undefined);
  const [shippingSettings, tagPages, areEmailAlertsEnabled] = await Promise.all([
    getPublicShippingSettings().catch(() => null),
    getProductTagPages(product),
    getPublicEmailAlertsEnabled(),
  ]);
  const breadcrumbs = [
    { name: 'Home', path: '/' },
    { name: 'Products', path: '/products' },
    { name: product.name, path: productPath },
  ];
  const breadcrumbJsonLd = buildBreadcrumbListJsonLd(breadcrumbs);
  const productStructuredData = buildProductJsonLd(product, {
    canonicalPath: productPath,
    shippingSettings,
  });

  if (!productStructuredData) {
    console.warn('[seo] Product structured data omitted because no valid image is available.', {
      productId: product.id,
      slug: product.slug,
    });
  }

  const productJsonLd = productStructuredData
    ? [breadcrumbJsonLd, productStructuredData]
    : [breadcrumbJsonLd];
  const assurance = <ProductAssurance shippingSettings={shippingSettings} />;
  const soldOutAlert = areEmailAlertsEnabled ? <BackInStockAlert productId={product.id} /> : null;

  const accordionItems: Array<{ content: ReactNode; trigger: string; value: string }> = [
    {
      value: 'details',
      trigger: 'Product Details',
      content: <p className="whitespace-pre-line">{productDescription}</p>,
    },
  ]

  if (product.productType === 'kuji') {
    accordionItems.unshift({
      value: 'kuji-instructions',
      trigger: 'How Ichiban Kuji Works',
      content: (
        <>
          Each ticket guarantees a prize from this lineup. Purchase the quantity of tickets you want, check out, and
          reveal your prizes after payment.{' '}
          <Link href="/ichiban-kuji" className="font-medium text-foreground underline underline-offset-4">
            Learn how Ichiban Kuji works
          </Link>
        </>
      ),
    })
  }

  return (
    <div className="container mx-auto px-4 pt-3 pb-12 sm:px-6 sm:pt-6 md:pb-16 lg:px-8">
      <ProductViewTracker product={product} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(productJsonLd) }}
      />
      <Breadcrumbs items={breadcrumbs} className="mb-3 md:mb-6" />
      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 md:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:gap-16">
        <div className="min-w-0 md:sticky md:top-24 md:self-start">
          <ProductGallery product={product} priority />
        </div>

        <div className="relative z-10 flex flex-col">
          <div className="flex flex-wrap items-center gap-2">
            {product.collections.map((collection) => (
              <Link
                key={collection.id}
                href={`/collections/${encodeURIComponent(collection.slug)}`}
                className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-primary-strong transition-all duration-150 hover:border-primary/50 hover:bg-primary/15 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {collection.name}
              </Link>
            ))}
          </div>

          <h1 className="mt-3 text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-3xl md:mt-4 lg:text-4xl">
            {product.name}
          </h1>

          {product.productType === 'kuji' ? (
            <>
              <div className="mt-5 flex flex-wrap items-baseline gap-2">
                <span className="text-2xl font-semibold text-primary-strong">
                  {formatPrice(product.priceCents, product.currency)}
                </span>
                <span className="text-sm text-muted-foreground">{product.currency ?? 'CAD'} per ticket</span>
              </div>
              <ProductInventoryStatus product={product} variant="detail" />
              <ProductActions assurance={assurance} product={product} soldOutAlert={soldOutAlert} />
            </>
          ) : (
            <StandardProductPurchasePanel assurance={assurance} product={product} soldOutAlert={soldOutAlert} />
          )}
        </div>
      </div>

      {product.productType === 'kuji' && product.kujiPrizes ? (
        <KujiPrizesView prizes={product.kujiPrizes} />
      ) : null}

      <div className='lg:mx-auto lg:max-w-4/5'>
        <Accordion className="border mt-8">
          {accordionItems.map((item) => (
            <AccordionItem
              key={item.value}
              value={item.value}
              className="border-b last:border-b-0"
            >
              <AccordionTrigger headingLevel="h2">{item.trigger}</AccordionTrigger>
              <AccordionContent>{item.content}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>

        {tagPages.length > 0 ? (
          <nav aria-labelledby="product-tag-pages-heading" className="mt-8">
            <h2 id="product-tag-pages-heading" className="mb-3 text-base font-semibold text-foreground">Shop more</h2>
            <CollectionPageLinks pages={tagPages} />
          </nav>
        ) : null}
      </div>

      <Suspense fallback={<ProductRecommendationsFallback />}>
        <ProductRecommendations product={product} />
      </Suspense>
    </div>
  );
}
