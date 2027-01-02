import 'server-only';

import type { AxiosRequestConfig } from 'axios';
import { cache } from 'react';
import type { IHomepagePhotos } from '@/interfaces/home';
import type { ICollection } from '@/interfaces/product';
import {
  getPublicCollections,
  getPublicHomepagePhotos,
  getPublicProductsPage,
  getPublicTagFacets,
  getPublicTags,
} from '@/lib/api/public-storefront';
import { COLLECTION_PAGE_PHOTO_PICKS } from '@/lib/collection-page-photos';
import type { TCollectionPage, TCollectionPageCard, TCollectionPagePhoto, TTagPageGroups } from '@/lib/collection-pages';
import { TagType } from '@/lib/tag-types';
import { getProductCoverImage } from '@/utils/product-images';

type TRequestOptions = Pick<AxiosRequestConfig, 'signal' | 'timeout'>;

// A page with a single product says nothing the product page doesn't.
const MIN_TAG_PAGE_PRODUCTS = 2;

// Shown on the home page by the store's choice, even with a single product.
const HOME_PAGE_EXTRA_SLUGS = new Set(['oshi-no-ko']);

const TAG_PAGE_GROUPS: Record<string, keyof TTagPageGroups | undefined> = {
  [TagType.BRAND]: 'brands',
  [TagType.CHARACTER]: 'characters',
  [TagType.SERIES]: 'series',
};

/** Whether a page has too few products to be linked to or listed in search engines. */
export function isThinCollectionPage(page: Pick<TCollectionPage, 'productCount'>) {
  return page.productCount !== undefined && page.productCount < MIN_TAG_PAGE_PRODUCTS;
}

function toCollectionPage(collection: ICollection): TCollectionPage {
  return {
    description: collection.description,
    kind: 'collection',
    name: collection.name,
    slug: collection.slug,
  };
}

function compareByProductCount(left: TCollectionPage, right: TCollectionPage) {
  return (right.productCount ?? 0) - (left.productCount ?? 0) || left.name.localeCompare(right.name);
}

/** Active collections in the order the store set. */
export async function getPublicCollectionPages(requestOptions?: TRequestOptions): Promise<TCollectionPage[]> {
  const collections = await getPublicCollections(requestOptions);

  return collections
    .filter((collection) => collection.isActive)
    .sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name))
    .map(toCollectionPage);
}

/**
 * Collections that are a kind of product (Plush, Keychains & Charms), in the order the store set.
 * Leaves out Featured and any collection that is also a brand, character or series.
 */
export async function getPublicCategoryPages(): Promise<TCollectionPage[]> {
  const [collections, tags] = await Promise.all([getPublicCollectionPages(), getPublicTags()]);
  const otherSlugs = new Set(tags.filter((tag) => TAG_PAGE_GROUPS[tag.tagType]).map((tag) => tag.slug));

  return collections.filter(({ slug }) => slug !== 'featured' && !otherSlugs.has(slug));
}

/**
 * Characters (all Sanrio so far), then series, each biggest first, so the Sanrio ones stay together.
 * Unlike the tag page groups, it keeps one that has a collection (Chiikawa), since both share an address.
 */
export async function getPublicCharacterAndSeriesPages(): Promise<TCollectionPage[]> {
  const facets = await getPublicTagFacets();

  return [TagType.CHARACTER, TagType.SERIES].flatMap((type) => facets
    .filter(({ tagType }) => tagType === type)
    .map(({ name, productCount, slug }): TCollectionPage => ({ description: null, kind: 'tag', name, productCount, slug }))
    .filter((page) => !isThinCollectionPage(page) || HOME_PAGE_EXTRA_SLUGS.has(page.slug))
    .sort(compareByProductCount));
}

function getPickedPhoto(slug: string, photos: IHomepagePhotos | null): TCollectionPagePhoto | null {
  const pick = COLLECTION_PAGE_PHOTO_PICKS[slug];
  if (!pick || !photos) return null;

  const url = pick.prizeCode
    ? photos.prizes.find((prize) => prize.slug === pick.productSlug && prize.prizeCode === pick.prizeCode)?.url
    : photos.images.filter((image) => image.slug === pick.productSlug)[pick.photoIndex ?? 0]?.url;

  return url ? { focus: pick.focus, url, zoom: pick.zoom } : null;
}

/** Regular products come first, since a kuji photo is usually a poster. */
async function getFirstProductPhoto(page: TCollectionPage): Promise<TCollectionPagePhoto | null> {
  const listing = await getPublicProductsPage(
    page.kind === 'collection' ? { collection: page.slug } : { tag: page.slug },
  );
  const products = listing.items.filter((product) => product.images.length > 0);
  const product = products.find(({ productType }) => productType === 'standard') ?? products[0];
  const url = product && getProductCoverImage(product)?.url;

  return url ? { url } : null;
}

/** Adds a photo to each page. A page still gets its card when no photo can be loaded. */
export async function addCollectionPagePhotos(pages: TCollectionPage[]): Promise<TCollectionPageCard[]> {
  const slugs = pages.flatMap(({ slug }) => {
    const pick = COLLECTION_PAGE_PHOTO_PICKS[slug];
    return pick ? [pick.productSlug] : [];
  });
  const batch = [...new Set(slugs)].sort().join(',');
  const photos = batch ? await getPublicHomepagePhotos(batch).catch(() => null) : null;
  const cards = pages.map((page) => ({ ...page, photo: getPickedPhoto(page.slug, photos) }));

  // A missing batch must not turn into a burst of simultaneous listing requests.
  const missing = cards.filter((card) => !card.photo);
  const concurrency = 3;
  for (let i = 0; i < missing.length; i += concurrency) {
    const results = await Promise.allSettled(missing.slice(i, i + concurrency).map(async (card) => {
      card.photo = await getFirstProductPhoto(card);
    }));
    // If the entire group failed, keep the links and avoid waiting through more timeouts.
    if (results.every(({ status }) => status === 'rejected')) break;
  }
  return cards;
}

/** Tag pages worth linking to, biggest first. A tag whose slug belongs to a collection has no page of its own. */
export async function getPublicTagPageGroups(requestOptions?: TRequestOptions): Promise<TTagPageGroups> {
  const [collections, facets] = await Promise.all([
    getPublicCollectionPages(requestOptions),
    getPublicTagFacets(requestOptions),
  ]);
  const collectionSlugs = new Set(collections.map((collection) => collection.slug));
  const groups: TTagPageGroups = { brands: [], characters: [], series: [] };

  for (const { name, productCount, slug, tagType } of facets) {
    const group = TAG_PAGE_GROUPS[tagType];
    const page: TCollectionPage = { description: null, kind: 'tag', name, productCount, slug };

    if (group && !collectionSlugs.has(slug) && !isThinCollectionPage(page)) {
      groups[group].push(page);
    }
  }

  for (const pages of Object.values(groups)) {
    pages.sort(compareByProductCount);
  }

  return groups;
}

/** Finds the page for an address under /collections. Null means there is none; a failed request rejects. */
export const findPublicCollectionPage = cache(async (slug: string): Promise<TCollectionPage | null> => {
  const collection = (await getPublicCollections()).find((item) => item.slug === slug && item.isActive);

  if (collection) {
    return toCollectionPage(collection);
  }

  // Without counts the page stays as it is, so a short outage can't take it out of search results.
  const [tags, facets] = await Promise.all([getPublicTags(), getPublicTagFacets().catch(() => null)]);
  const facet = facets?.find((item) => item.slug === slug);
  // The two lists refresh separately, and a new tag may be in only one of them for a few minutes.
  const tag = tags.find((item) => item.slug === slug) ?? facet;

  if (!tag || !TAG_PAGE_GROUPS[tag.tagType]) {
    return null;
  }

  return {
    description: tag.description ?? null,
    kind: 'tag',
    name: tag.name,
    productCount: facets ? facet?.productCount ?? 0 : undefined,
    slug,
  };
});
