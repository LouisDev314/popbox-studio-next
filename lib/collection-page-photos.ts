/** One of the store's own photos to stand for a category, character or series on the home page. */
type TCollectionPagePhotoPick = {
  /** Part of the photo to keep when it is cropped or zoomed, as a CSS position. */
  focus?: string;
  /** Which of the product's photos to use. The first one when left out. */
  photoIndex?: number;
  /** Kuji prize whose photo to use instead of the product's own. */
  prizeCode?: string;
  productSlug: string;
  /** Crops out printed labels or empty space. */
  zoom?: number;
};

/**
 * Chosen by hand, by page address. A page that isn't here, or whose product is gone, uses the first
 * photo of one of its own products.
 */
export const COLLECTION_PAGE_PHOTO_PICKS: Partial<Record<string, TCollectionPagePhotoPick>> = {
  // Categories
  'blind-boxes': { productSlug: 'skullpanda-winter-symphony-series-plush', photoIndex: 1 },
  'keychains-charms': { productSlug: 'sanrio-hello-kitty-mermaid-beads-charm-keychain' },
  plush: { productSlug: 'sanrio-baby-plush-mascot-keychain', focus: '50% 66%' },
  // Characters and series
  'cardcaptor-sakura': { productSlug: 'kuji-cardcaptor-sakura-25th-anniversary' },
  'charmmy-kitty': { productSlug: 'sanrio-charmmy-kitty-2026-new-year-dress-series-2-plush-mascot-keychain', zoom: 1.3, focus: '85% 50%' },
  chiikawa: { productSlug: 'ichiban-kuji-chiikawa-sweets-shop', prizeCode: 'A' },
  'detective-conan': { productSlug: 'kuji-detective-conan-best-rivals-collection', prizeCode: 'A', zoom: 1.4, focus: '55% 0%' },
  digimon: { productSlug: 'ichiban-kuji-digimon-circus-party', prizeCode: 'A', zoom: 1.5, focus: '48% 30%' },
  'hello-kitty': { productSlug: 'hello-kitty-classic-series-plush-mascot-keychain', zoom: 1.35, focus: '58% 58%' },
  'honkai-star-rail': { productSlug: 'honkai-star-rail-acheron-white-hair-version-plush' },
  kuromi: { productSlug: 'kuji-my-melody-kuromi-sweet-afternoon-tea', prizeCode: 'B' },
  'my-melody': { productSlug: 'sanrio-my-melody-forest-lace-plush' },
  'my-sweet-piano': { productSlug: 'sanrio-my-sweet-piano-star-bottle-plush-mascot-holder' },
  'oshi-no-ko': { productSlug: 'ichiban-kuji-oshi-no-ko-white-angels', prizeCode: 'LO', zoom: 1.7, focus: '55% 10%' },
  pompompurin: { productSlug: 'sanrio-pompompurin-fragaria-memories-plush-mascot-keychain', zoom: 1.25, focus: '63% 66%' },
  sugarbunnies: { productSlug: 'sanrio-sugarbunnies-ribbon-style-clear-file-folder', zoom: 2.1, focus: '48% 38%' },
  usahana: { productSlug: 'sanrio-usahana-flower-loving-bee-secret-mini-mascot' },
};
