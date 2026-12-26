import type { Metadata } from 'next';
import getPublicEnvConfig from '@/configs/public-env';
import type { IProduct, IProductCard } from '@/interfaces/product';
import type { IShippingSettings } from '@/interfaces/shipping';
import {
  getFirstParamValue,
  parsePageParam,
  parseProductTypeParam,
} from '@/lib/storefront-product-filters';
import { resolveSeoProductImages } from '@/lib/seo-product-images';
import { TagType } from '@/lib/tag-types';
import { formatPrice } from '@/lib/utils';
import { isLastOnePrizeTier } from '@/lib/kuji-prize-codes';
import { getProductInventoryState } from '@/utils/product-stock';

export const BRAND_NAME = 'PopBox Studio';
// What people call the shop. Google can show it as the site name.
const BRAND_SHORT_NAME = 'PopBox';
export const SUPPORT_EMAIL = 'ca.support@popboxstudio.com';
// Business days. The Shipping & Returns page, the Terms and the FAQ promise the same in text edited in admin: change them together.
// We never say when an order arrives, only when it ships.
const SHIPPING_DAYS = { min: 3, max: 7 };
/** The one wording for when orders ship: "Your order will be shipped within 3–7 business days." */
export const SHIPPED_WITHIN_TEXT = `shipped within ${SHIPPING_DAYS.min}–${SHIPPING_DAYS.max} business days`;
export const DEFAULT_OG_IMAGE_PATH = '/opengraph-image.png';
export const DEFAULT_SITE_DESCRIPTION =
  'PopBox Studio is a Canadian anime shop specializing in Ichiban Kuji, anime merchandise, and anime collectibles. We ship authentic anime products to customers across all provinces and territories in Canada.';

const SOCIAL_PROFILE_URLS = [
  'https://www.tiktok.com/@popbox_studio',
  'https://www.instagram.com/popbox_studio/',
  'https://www.facebook.com/p/PopBox-Studio-61574809973184/',
  'https://x.com/popbox_studio',
  'https://www.threads.com/@popbox_studio',
];

// Google cuts off longer titles and descriptions.
const MAX_TITLE_LENGTH = 60;
const MAX_PRODUCT_DESCRIPTION_LENGTH = 160;

// Collections named after a kind of product. Any other collection is a series or character: "Sanrio Merch in Canada".
const COLLECTION_TITLES: Record<string, string> = {
  'blind-boxes': 'Blind Boxes',
  featured: 'Featured Anime Merch',
  'keychains-charms': 'Anime Keychains & Charms in Canada',
  plush: 'Anime Plush in Canada',
};

type SearchParamValue = string | string[] | undefined;
type JsonLdPrimitive = string | number | boolean | null;
type JsonLdValue = JsonLdPrimitive | JsonLdObject | JsonLdValue[];
type JsonLdObject = {
  [key: string]: JsonLdValue | undefined;
};

export function serializeJsonLd(value: JsonLdObject | JsonLdObject[]): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

export type TRouteSearchParams = Record<string, SearchParamValue>;

export type TBreadcrumbItem = {
  name: string;
  path: string;
};

type TCreatePageMetadataOptions = {
  title?: string;
  absoluteTitle?: string;
  description: string;
  path: string;
  noIndex?: boolean;
  openGraphImages?: NonNullable<Metadata['openGraph']>['images'];
};

type TCatalogSeoState = {
  canonicalPath: string;
  /** Set on page 2 and later. */
  page?: number;
  shouldIndex: boolean;
  type?: 'standard' | 'kuji';
};

type TProductJsonLdOptions = {
  canonicalPath: string;
  shippingSettings?: IShippingSettings | null;
};

function hasMeaningfulValue(value: SearchParamValue) {
  if (Array.isArray(value)) {
    return value.some((entry) => entry.trim().length > 0);
  }

  return !!value?.trim().length;
}

function getMeaningfulKeys(searchParams: TRouteSearchParams): string[] {
  return Object.entries(searchParams)
    .filter(([, value]) => hasMeaningfulValue(value))
    .map(([key]) => key);
}

function buildFullTitle(title: string) {
  return `${title} | ${BRAND_NAME}`;
}

/** The product name with the store name after it, or alone when both don't fit. */
export function buildProductPageTitle(productName: string) {
  const fullTitle = buildFullTitle(productName);

  return fullTitle.length <= MAX_TITLE_LENGTH ? fullTitle : productName;
}

export function buildListingPageTitle(title: string, page?: number) {
  return page ? `${title}, Page ${page}` : title;
}

export function getCollectionPageTitle(collection: { name: string; slug: string }) {
  return COLLECTION_TITLES[collection.slug] ?? `${collection.name} Merch in Canada`;
}

export function buildAbsoluteUrl(path: string) {
  return new URL(path, getPublicEnvConfig().siteUrl).toString();
}

export function truncateMetaDescription(value: string, maxLength = 160) {
  const normalizedValue = value.replace(/\s+/g, ' ').trim();

  if (normalizedValue.length <= maxLength) {
    return normalizedValue;
  }

  const truncatedValue = normalizedValue.slice(0, maxLength + 1);
  const lastWhitespaceIndex = truncatedValue.lastIndexOf(' ');

  return `${truncatedValue.slice(0, lastWhitespaceIndex > 0 ? lastWhitespaceIndex : maxLength).trim()}...`;
}

/** Shortens text to whole sentences, or to whole words when even the first sentence is too long. */
function takeWholeSentences(value: string, maxLength: number) {
  const text = value.replace(/\s+/g, ' ').trim();

  if (text.length <= maxLength) {
    return text;
  }

  // Skip early matches, so "Vol. 3" or "Haikyu!!" near the start isn't taken for a whole sentence.
  const sentenceEnds = [...text.slice(0, maxLength + 1).matchAll(/[.!?](?= )/g)]
    .map((match) => match.index + 1)
    .filter((end) => end >= 40);

  return sentenceEnds.length > 0
    ? text.slice(0, sentenceEnds.at(-1))
    : truncateMetaDescription(text, maxLength - 3);
}

function describeKujiPrizes(product: IProduct, maxLength: number) {
  const prizeNames = [...product.kujiPrizes]
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .filter((prize) => prize.remainingQuantity > 0 && !isLastOnePrizeTier(prize.prizeTier))
    .map((prize) => prize.name.trim());

  for (let count = Math.min(3, prizeNames.length); count > 0; count -= 1) {
    const names = new Intl.ListFormat('en-CA').format(prizeNames.slice(0, count));
    const sentence = `Prizes include ${names}. Every ticket wins.`;

    if (sentence.length <= maxLength) {
      return sentence;
    }
  }

  return null;
}

/** The text under a product in search results: what it is, what it costs and where it ships. */
export function buildProductMetaDescription(product: IProduct) {
  const description = product.description?.trim() || `${product.name} at ${BRAND_NAME}, an anime store in Canada.`;
  const isKuji = product.productType === 'kuji';

  if (getProductInventoryState(product).status === 'sold_out') {
    return takeWholeSentences(description, MAX_PRODUCT_DESCRIPTION_LENGTH);
  }

  const price = formatPrice(isKuji ? product.priceCents : product.minPriceCents, product.currency);
  const priceText = isKuji ? `${price} per ticket` : product.hasPriceRange ? `From ${price}` : price;
  const ending = ` ${priceText}. Ships across Canada.`;
  const maxOpeningLength = MAX_PRODUCT_DESCRIPTION_LENGTH - ending.length;
  const opening = (isKuji ? describeKujiPrizes(product, maxOpeningLength) : null)
    ?? takeWholeSentences(description, maxOpeningLength);

  return `${opening}${ending}`;
}

export function buildExcerpt(value: string, fallback: string) {
  const normalizedValue = value.trim();

  if (!normalizedValue) {
    return fallback;
  }

  const [firstParagraph = normalizedValue] = normalizedValue.split(/\n\n+/);

  return truncateMetaDescription(firstParagraph, 170);
}

export function getNoIndexRobots(): NonNullable<Metadata['robots']> {
  return {
    index: false,
    follow: true,
    googleBot: {
      index: false,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  };
}

export function getDefaultRobots(): NonNullable<Metadata['robots']> {
  return {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  };
}

export function createPageMetadata(options: TCreatePageMetadataOptions): Metadata {
  const resolvedTitle = options.absoluteTitle
    ? options.absoluteTitle
    : options.title
      ? buildFullTitle(options.title)
      : BRAND_NAME;
  const openGraphImages = options.openGraphImages ?? [
    {
      url: DEFAULT_OG_IMAGE_PATH,
      width: 1200,
      height: 630,
      alt: BRAND_NAME,
    },
  ];
  const metadata: Metadata = {
    applicationName: BRAND_NAME,
    description: options.description,
    alternates: {
      canonical: options.path,
    },
    openGraph: {
      title: resolvedTitle,
      description: options.description,
      url: options.path,
      siteName: BRAND_NAME,
      locale: 'en_CA',
      type: 'website',
      images: openGraphImages,
    },
    twitter: {
      card: 'summary_large_image',
      title: resolvedTitle,
      description: options.description,
      images: openGraphImages,
    },
    robots: getDefaultRobots(),
  };

  if (options.absoluteTitle) {
    metadata.title = {
      absolute: options.absoluteTitle,
    };
  } else if (options.title) {
    metadata.title = options.title;
  }

  if (options.noIndex) {
    metadata.robots = getNoIndexRobots();
  }

  return metadata;
}

// All sales are final. The policy page covers the one exception, a wrong item.
const RETURN_POLICY_JSON_LD: JsonLdObject = {
  '@type': 'MerchantReturnPolicy',
  applicableCountry: 'CA',
  returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
};

export function buildOrganizationJsonLd(): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'OnlineStore',
    name: BRAND_NAME,
    alternateName: BRAND_SHORT_NAME,
    url: buildAbsoluteUrl('/'),
    logo: buildAbsoluteUrl('/store-logo.png'),
    description: DEFAULT_SITE_DESCRIPTION,
    email: SUPPORT_EMAIL,
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Calgary',
      addressRegion: 'AB',
      addressCountry: 'CA',
    },
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: SUPPORT_EMAIL,
      url: buildAbsoluteUrl('/contact'),
    },
    hasMerchantReturnPolicy: RETURN_POLICY_JSON_LD,
    sameAs: SOCIAL_PROFILE_URLS,
  };
}

export function buildWebsiteJsonLd(description = DEFAULT_SITE_DESCRIPTION): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: BRAND_NAME,
    alternateName: BRAND_SHORT_NAME,
    url: buildAbsoluteUrl('/'),
    description,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${buildAbsoluteUrl('/search/results')}?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildBreadcrumbListJsonLd(items: TBreadcrumbItem[]): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: buildAbsoluteUrl(item.path),
    })),
  };
}

function getProductOfferAvailability(product: IProduct | IProductCard): string | undefined {
  if (product.productType === 'standard') {
    return product.isSoldOut
      ? 'https://schema.org/OutOfStock'
      : 'https://schema.org/InStock';
  }

  const inventoryState = getProductInventoryState(product);

  if (!inventoryState.hasInventoryData) {
    return undefined;
  }

  if (inventoryState.status === 'sold_out') {
    return 'https://schema.org/OutOfStock';
  }

  if (inventoryState.status === 'low_stock') {
    return 'https://schema.org/LimitedAvailability';
  }

  return 'https://schema.org/InStock';
}

function buildDayRangeJsonLd(days: { min: number; max: number }): JsonLdObject {
  return {
    '@type': 'QuantitativeValue',
    minValue: days.min,
    maxValue: days.max,
    unitCode: 'DAY',
  };
}

function buildOfferShippingDetailsJsonLd(
  shippingSettings: IShippingSettings | null | undefined,
): JsonLdObject | undefined {
  if (!shippingSettings) {
    return undefined;
  }

  return {
    '@type': 'OfferShippingDetails',
    shippingDestination: {
      '@type': 'DefinedRegion',
      addressCountry: 'CA',
    },
    shippingRate: {
      '@type': 'MonetaryAmount',
      value: (shippingSettings.flatShippingCents / 100).toFixed(2),
      currency: shippingSettings.currency,
    },
    deliveryTime: {
      '@type': 'ShippingDeliveryTime',
      handlingTime: buildDayRangeJsonLd(SHIPPING_DAYS),
    },
  };
}

export function buildProductJsonLd(
  product: IProduct,
  options: TProductJsonLdOptions,
): JsonLdObject | null {
  const canonicalUrl = buildAbsoluteUrl(options.canonicalPath);
  const productImages = resolveSeoProductImages(product.images);

  if (productImages.length === 0) {
    return null;
  }

  const shippingDetails = buildOfferShippingDetailsJsonLd(options.shippingSettings);
  const offerAvailability = getProductOfferAvailability(product);
  const productDescription = product.description?.trim() || product.name;
  const sku = product.sku?.trim();
  const brandName = product.tags.find((tag) => tag.tagType === TagType.BRAND)?.name.trim();

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: productDescription,
    url: canonicalUrl,
    image: productImages,
    category: product.productType === 'kuji' ? 'Ichiban Kuji' : 'Anime merchandise',
    ...(brandName
      ? {
        brand: {
          '@type': 'Brand',
          name: brandName,
        },
      }
      : {}),
    ...(sku
      ? {
        sku,
      }
      : {}),
    offers: product.productType === 'standard' && product.hasPriceRange
      ? {
        '@type': 'AggregateOffer',
        url: canonicalUrl,
        lowPrice: (product.minPriceCents / 100).toFixed(2),
        highPrice: (product.maxPriceCents / 100).toFixed(2),
        offerCount: product.variants?.length ?? 1,
        priceCurrency: product.currency,
        ...(offerAvailability ? { availability: offerAvailability } : {}),
      }
      : {
        '@type': 'Offer',
        url: canonicalUrl,
        price: (
          (product.productType === 'standard'
            ? product.minPriceCents
            : product.priceCents) / 100
        ).toFixed(2),
        priceCurrency: product.currency,
        itemCondition: 'https://schema.org/NewCondition',
        seller: {
          '@type': 'Organization',
          name: BRAND_NAME,
        },
        ...(offerAvailability ? { availability: offerAvailability } : {}),
        ...(shippingDetails ? { shippingDetails } : {}),
        hasMerchantReturnPolicy: RETURN_POLICY_JSON_LD,
      },
  };
}

export function buildProductItemListJsonLd(
  products: IProductCard[],
  path: string,
): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    url: buildAbsoluteUrl(path),
    numberOfItems: products.length,
    itemListElement: products.map((product, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: buildAbsoluteUrl(`/products/${product.slug}`),
    })),
  };
}

// Each page lists different products, so it keeps its own address instead of pointing at page 1.
function withPageParam(path: string, page: number | undefined) {
  return page ? `${path}${path.includes('?') ? '&' : '?'}page=${page}` : path;
}

export function getProductsListingSeoState(searchParams: TRouteSearchParams): TCatalogSeoState & {
  collection?: string;
} {
  const collection = getFirstParamValue(searchParams.collection)?.trim() || undefined;
  const type = parseProductTypeParam(searchParams.type);
  const page = parsePageParam(searchParams.page);
  const meaningfulKeys = getMeaningfulKeys(searchParams);
  const knownKeys = new Set(['collection', 'page', 'sort', 'tag', 'type']);
  const hasUnknownParams = meaningfulKeys.some((key) => !knownKeys.has(key));
  const hasSort = hasMeaningfulValue(searchParams.sort);
  const hasTag = hasMeaningfulValue(searchParams.tag);
  const hasInvalidType = hasMeaningfulValue(searchParams.type) && !type;
  const hasInvalidPage = hasMeaningfulValue(searchParams.page) && !page;
  const shouldIndex =
    !collection &&
    !hasSort &&
    !hasTag &&
    !hasUnknownParams &&
    !hasInvalidType &&
    !hasInvalidPage;
  const basePath = collection
    ? `/collections/${encodeURIComponent(collection)}`
    : type
      ? `/products?type=${type}`
      : '/products';

  return {
    canonicalPath: shouldIndex ? withPageParam(basePath, page) : basePath,
    page,
    shouldIndex,
    type,
    collection,
  };
}

export function getCollectionListingSeoState(
  slug: string,
  searchParams: TRouteSearchParams,
): TCatalogSeoState {
  const basePath = `/collections/${encodeURIComponent(slug)}`;
  const page = parsePageParam(searchParams.page);
  const shouldIndex = getMeaningfulKeys(searchParams).every((key) => key === 'page' && page !== undefined);

  return {
    canonicalPath: shouldIndex ? withPageParam(basePath, page) : basePath,
    page,
    shouldIndex,
    type: parseProductTypeParam(searchParams.type),
  };
}
