import type { Metadata } from 'next';
import { StorefrontHome } from '@/components/home/storefront-home';
import {
  addCollectionPagePhotos,
  getPublicCategoryPages,
  getPublicCharacterAndSeriesPages,
} from '@/lib/api/public-collection-pages';
import { getPublicEmailAlertsEnabled, getPublicHomepageData } from '@/lib/api/public-storefront';
import {
  buildOrganizationJsonLd,
  buildWebsiteJsonLd,
  createPageMetadata,
  serializeJsonLd,
} from '@/lib/seo';

export const revalidate = 300;

const HOME_PAGE_DESCRIPTION =
  'Shop anime merch and Ichiban Kuji online in Canada: plush, keychains and character goods from Sanrio, Chiikawa, Honkai: Star Rail and more.';

export const metadata: Metadata = createPageMetadata({
  absoluteTitle: 'PopBox Studio | Anime Merch & Ichiban Kuji in Canada',
  description: HOME_PAGE_DESCRIPTION,
  path: '/',
});

export default async function StoreRootPage() {
  // Let failed regeneration reject so ISR retains the last successful homepage.
  // Cold failures are handled by the store error boundary, not cached as success.
  const [homeData, categoryPages, characterAndSeriesPages, isEmailSignupOpen] = await Promise.all([
    getPublicHomepageData(),
    getPublicCategoryPages().then(addCollectionPagePhotos).catch(() => []),
    getPublicCharacterAndSeriesPages().then(addCollectionPagePhotos).catch(() => []),
    getPublicEmailAlertsEnabled(),
  ]);

  const siteJsonLd = [
    buildOrganizationJsonLd(),
    buildWebsiteJsonLd(HOME_PAGE_DESCRIPTION),
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(siteJsonLd) }}
      />
      <StorefrontHome
        categoryPages={categoryPages}
        characterAndSeriesPages={characterAndSeriesPages}
        homeData={homeData}
        isEmailSignupOpen={isEmailSignupOpen}
      />
    </>
  );
}
