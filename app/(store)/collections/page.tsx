import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { CollectionPageLinks } from '@/components/storefront/collection-page-links';
import { getPublicCollectionPages, getPublicTagPageGroups } from '@/lib/api/public-collection-pages';
import { buildBreadcrumbListJsonLd, createPageMetadata, serializeJsonLd } from '@/lib/seo';

export const revalidate = 300;

const breadcrumbs = [
  { name: 'Home', path: '/' },
  { name: 'Collections', path: '/collections' },
];

export const metadata: Metadata = createPageMetadata({
  title: 'Shop by Character, Series & Brand',
  description:
    'Find anime merch in Canada by character, series or brand: Sanrio, Chiikawa, Honkai: Star Rail and more at PopBox Studio. Ships across Canada.',
  path: '/collections',
});

export default async function CollectionsPage() {
  // Let a failed rebuild reject, so the last good version of the page stays up.
  const [collections, { brands, characters, series }] = await Promise.all([
    getPublicCollectionPages(),
    getPublicTagPageGroups(),
  ]);
  const sections = [
    { id: 'collections', title: 'Collections', pages: collections },
    { id: 'characters', title: 'Characters', pages: characters },
    { id: 'series', title: 'Series', pages: series },
    { id: 'brands', title: 'Brands', pages: brands },
  ].filter((section) => section.pages.length > 0);

  return (
    <div className="container mx-auto w-full px-4 pt-4 pb-16 sm:px-6 sm:pt-6 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildBreadcrumbListJsonLd(breadcrumbs)) }}
      />
      <Breadcrumbs items={breadcrumbs} className="mb-4" />
      <div className="max-w-3xl">
        <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-[2.75rem]">
          Shop by Character & Series
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
          Pick a favourite character, series or brand to see everything we carry for it.
        </p>
      </div>
      <div className="mt-10 space-y-10">
        {sections.map((section) => (
          <section key={section.id} aria-labelledby={`${section.id}-heading`} className="border-t border-border/70 pt-8">
            <h2 id={`${section.id}-heading`} className="mb-5 text-2xl font-semibold tracking-tight text-foreground">
              {section.title}
            </h2>
            <CollectionPageLinks pages={section.pages} />
          </section>
        ))}
      </div>
    </div>
  );
}
