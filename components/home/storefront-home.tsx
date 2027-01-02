import Link from 'next/link';
import { StorefrontBottomCta } from '@/components/home/storefront-bottom-cta';
import { HomeProductSection } from '@/components/home/home-product-section';
import { StorefrontEmailSignup } from '@/components/home/storefront-email-signup';
import { StorefrontFeaturedCarouselClient } from '@/components/home/storefront-featured-carousel-client';
import { StorefrontHero } from '@/components/home/storefront-hero';
import { StorefrontKujiBanner } from '@/components/home/storefront-kuji-banner';
import { StorefrontWelcome } from '@/components/home/storefront-welcome';
import { CollectionPageCards } from '@/components/storefront/collection-page-cards';
import { Button } from '@/components/ui/button';
import type { IHomepageData } from '@/interfaces/home';
import type { TCollectionPageCard } from '@/lib/collection-pages';

interface IStorefrontHomeProps {
  categoryPages: TCollectionPageCard[];
  characterAndSeriesPages: TCollectionPageCard[];
  homeData: IHomepageData;
  isEmailSignupOpen?: boolean;
}

const CAROUSEL_FEATURED_COUNT = 10;
// The Featured grid continues where the carousel stops, so no product shows in both.
const FEATURED_GRID_COUNT = 4;

interface IHomeLinkSectionProps {
  className: string;
  eagerCount?: number;
  id: string;
  layout: 'large' | 'small';
  pages: TCollectionPageCard[];
  title: string;
  viewAllHref?: string;
}

function HomeLinkSection(props: IHomeLinkSectionProps) {
  if (props.pages.length === 0) {
    return null;
  }

  const headingId = `${props.id}-heading`;

  return (
    <section aria-labelledby={headingId} className={props.className}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 md:mb-6">
        <h2 id={headingId} className="text-2xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {props.title}
        </h2>
        {props.viewAllHref ? (
          <Link
            href={props.viewAllHref}
            className="whitespace-nowrap text-sm font-medium underline underline-offset-3 transition-colors hover:text-foreground"
          >
            View All
          </Link>
        ) : null}
      </div>
      <CollectionPageCards layout={props.layout} pages={props.pages} eagerCount={props.eagerCount} />
    </section>
  );
}

export function StorefrontHome(props: IStorefrontHomeProps) {
  const { featured, trendingNow, allProductsPreview } = props.homeData;
  const hasFeatured = featured.length > 0;
  const carouselProducts = featured.slice(0, CAROUSEL_FEATURED_COUNT);
  const featuredGridProducts = featured.slice(CAROUSEL_FEATURED_COUNT);

  return (
    <div className="w-full">
      {hasFeatured ? (
        <>
          <h1 className="sr-only">
            PopBox Studio anime merchandise and Ichiban Kuji
          </h1>
          <StorefrontFeaturedCarouselClient featuredProducts={carouselProducts} />
        </>
      ) : (
        <StorefrontHero
          title="Discover Anime Merchandise"
          subtitle="Your source for Ichiban Kuji and authentic anime merchandise."
          ctaText="Shop Now"
          ctaLink="/products"
        />
      )}

      <div className="container mx-auto grid grid-cols-[repeat(auto-fit,minmax(min(9.5rem,100%),1fr))] gap-3 px-4 pt-4 pb-10 sm:flex sm:justify-center sm:px-6 lg:px-8 lg:pb-14">
        <Button asChild className="h-12 rounded-full px-3 font-semibold sm:min-w-52 sm:px-8">
          <Link href="/products?type=kuji">Shop Ichiban Kuji</Link>
        </Button>
        <Button asChild variant="outline" className="h-12 rounded-full px-3 font-semibold sm:min-w-52 sm:px-8">
          <Link href="/products">Shop all products</Link>
        </Button>
      </div>

      <div className="container mx-auto w-full px-4 pt-0 md:px-6 lg:px-8">
        <HomeProductSection
          listId="home_featured"
          title="Featured"
          products={featuredGridProducts}
          limit={FEATURED_GRID_COUNT}
          className="mb-16"
          headerClassName="mb-4 md:mb-6"
          viewAllHref="/collections/featured"
          revealImmediatelyCount={4}
        />

        <HomeLinkSection
          id="home-categories"
          title="Shop by Category"
          layout="large"
          pages={props.categoryPages}
          eagerCount={hasFeatured ? 0 : 3}
          className="mb-10 md:mb-12"
        />
        <HomeLinkSection
          id="home-characters-series"
          title="Shop by Character & Series"
          layout="small"
          pages={props.characterAndSeriesPages}
          viewAllHref="/collections"
          className="mb-16"
        />
      </div>

      <StorefrontKujiBanner />
      {props.isEmailSignupOpen ? <StorefrontEmailSignup /> : null}

      <div className="container mx-auto w-full px-4 pt-0 md:px-6 lg:px-8">
        <HomeProductSection
          listId="home_trending"
          title="Trending Now"
          products={trendingNow}
          limit={8}
          viewAllHref="/products?sort=trending"
        />

        <HomeProductSection
          listId="home_explore_more"
          title="Explore More"
          products={allProductsPreview}
          limit={16}
          viewAllHref="/products"
        />
      </div>

      <StorefrontWelcome />
      <StorefrontBottomCta />
    </div>
  );
}
