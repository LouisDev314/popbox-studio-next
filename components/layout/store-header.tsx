import { getPublicCollections, getPublicStoreBanner } from '@/lib/api/public-storefront';
import { HeaderSpacer } from '@/components/layout/header-spacer';
import { mapCollectionToNavItem } from '@/components/layout/store-navigation';
import { StoreHeaderClient } from '@/components/layout/store-header-client';

async function getActiveCollectionNavItems() {
  try {
    const collections = await getPublicCollections();

    return collections
      .filter((collection) => collection.isActive)
      .sort((left, right) => {
        if (left.sortOrder !== right.sortOrder) {
          return left.sortOrder - right.sortOrder;
        }

        return left.name.localeCompare(right.name);
      })
      .map(mapCollectionToNavItem);
  } catch {
    return [];
  }
}

// Shown while the header loads, and on static pages until the browser takes over.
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
