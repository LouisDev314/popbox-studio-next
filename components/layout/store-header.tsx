import { getPublicCollectionPages } from '@/lib/api/public-collection-pages';
import { getPublicStoreBanner } from '@/lib/api/public-storefront';
import { HeaderSpacer } from '@/components/layout/header-spacer';
import { COLLECTIONS_HUB_NAV_ITEM, mapCollectionToNavItem } from '@/components/layout/store-navigation';
import { StoreHeaderClient } from '@/components/layout/store-header-client';

async function getActiveCollectionNavItems() {
  try {
    const collections = await getPublicCollectionPages();

    return collections.length > 0 ? [...collections.map(mapCollectionToNavItem), COLLECTIONS_HUB_NAV_ITEM] : [];
  } catch {
    return [];
  }
}

// Holds the header's space while it loads.
export async function StoreHeaderFallback() {
  return <HeaderSpacer banner={await getPublicStoreBanner().catch(() => null)} />;
}

export async function StoreHeader() {
  const [collectionNavItems, initialBanner] = await Promise.all([
    getActiveCollectionNavItems(),
    getPublicStoreBanner().catch(() => null),
  ]);

  return <StoreHeaderClient collectionNavItems={collectionNavItems} initialBanner={initialBanner} />;
}
