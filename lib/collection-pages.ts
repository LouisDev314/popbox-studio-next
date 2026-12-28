/** A page under /collections: a collection, or a tag for a character, series or brand. */
export type TCollectionPage = {
  description: string | null;
  kind: 'collection' | 'tag';
  name: string;
  /** Unknown for collections, and for tags while the counts can't be loaded. */
  productCount?: number;
  slug: string;
};

export type TCollectionPagePhoto = {
  focus?: string;
  url: string;
  zoom?: number;
};

/** A page shown as a picture card. */
export type TCollectionPageCard = TCollectionPage & { photo: TCollectionPagePhoto | null };

export type TTagPageGroups = Record<'brands' | 'characters' | 'series', TCollectionPage[]>;

export function buildCollectionPagePath(slug: string) {
  return `/collections/${encodeURIComponent(slug)}`;
}
