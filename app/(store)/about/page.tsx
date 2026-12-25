import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { getPublicShippingSettings } from '@/lib/api/public-storefront';
import { createPageMetadata, PROCESSING_DAYS, SUPPORT_EMAIL, TRANSIT_DAYS } from '@/lib/seo';
import { formatPrice } from '@/lib/utils';

const whatWeSell = [
  {
    title: 'Ichiban Kuji',
    href: '/products?type=kuji',
    linkLabel: 'Shop Ichiban Kuji',
    description:
      'Prize draws from Japan where every ticket wins. Prizes range from figures and plush to towels and acrylic stands, and each page shows what is left.',
  },
  {
    title: 'Plush',
    href: '/collections/plush',
    linkLabel: 'Shop plush',
    description:
      'Plush of characters from Sanrio, Chiikawa, Honkai: Star Rail and other series, from palm-sized mascots to bigger sitting plush.',
  },
  {
    title: 'Keychains and charms',
    href: '/collections/keychains-charms',
    linkLabel: 'Shop keychains',
    description:
      'Mascot keychains, bag charms and mascot holders, with a lot of Hello Kitty, My Melody and Kuromi.',
  },
];

const linkClassName = 'font-medium text-foreground underline-offset-4 hover:underline';

export const metadata: Metadata = createPageMetadata({
  absoluteTitle: 'About PopBox Studio | Anime Store in Calgary, Canada',
  description:
    'PopBox Studio is an online anime store in Calgary, Alberta. We sell authentic Ichiban Kuji, plush, keychains and Sanrio merch, and ship across Canada.',
  path: '/about',
});

export default async function AboutPage() {
  const shipping = await getPublicShippingSettings().catch(() => null);
  const facts = [
    { label: 'Based in', value: 'Calgary, Alberta' },
    { label: 'Ships to', value: 'Every province and territory in Canada' },
    { label: 'Sells', value: 'Ichiban Kuji, plush, keychains and anime merch' },
    { label: 'Email', value: SUPPORT_EMAIL },
  ];

  return (
    <div className="bg-background">
      <section className="border-b border-border/60">
        <div className="container mx-auto px-4 py-16 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)] lg:items-end">
            <div className="max-w-3xl">
              <p className="text-sm font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                About PopBox Studio
              </p>
              <h1 className="mt-5 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
                Anime merch and Ichiban Kuji, shipped from Calgary to all of Canada
              </h1>
              <p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">
                PopBox Studio is a small online store for anime fans in Canada. We sell authentic Ichiban Kuji,
                plush, keychains and character goods from Sanrio, Chiikawa, Honkai: Star Rail and more.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" className="rounded-full px-8">
                  <Link href="/products">Shop anime merch</Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="rounded-full px-8">
                  <Link href="/products?type=kuji">Shop Ichiban Kuji</Link>
                </Button>
              </div>
            </div>

            <dl className="rounded-4xl border border-border/70 bg-background p-6 shadow-sm sm:p-7">
              {facts.map((fact) => (
                <div key={fact.label} className="border-b border-border/60 py-4 first:pt-0 last:border-b-0 last:pb-0">
                  <dt className="text-sm text-muted-foreground">{fact.label}</dt>
                  <dd className="mt-1 text-base font-semibold wrap-anywhere text-foreground">
                    {fact.value === SUPPORT_EMAIL ? (
                      <a href={`mailto:${SUPPORT_EMAIL}`} className="underline-offset-4 hover:underline">{SUPPORT_EMAIL}</a>
                    ) : fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <section className="border-b border-border/60 bg-muted/20">
        <div className="container mx-auto px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">What we sell</h2>
          <div className="mt-8 grid gap-6 lg:grid-cols-3">
            {whatWeSell.map((item) => (
              <section
                key={item.title}
                className="flex flex-col rounded-[1.75rem] border border-border/70 bg-background p-6 shadow-sm"
              >
                <h3 className="text-xl font-semibold tracking-tight text-foreground">{item.title}</h3>
                <p className="mt-3 flex-1 text-sm leading-7 text-muted-foreground">{item.description}</p>
                <p className="mt-4 text-sm">
                  <Link href={item.href} className={linkClassName}>{item.linkLabel}</Link>
                </p>
              </section>
            ))}
          </div>
        </div>
      </section>

      <section className="container mx-auto px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">How shipping works</h2>
            <div className="mt-4 space-y-4 text-base leading-7 text-muted-foreground">
              <p>
                We only ship within Canada. Orders usually leave within {PROCESSING_DAYS.min}–{PROCESSING_DAYS.max} business
                days, and most arrive {TRANSIT_DAYS.min}–{TRANSIT_DAYS.max} business days after that.
              </p>
              {shipping ? (
                <p>
                  Shipping is a flat {formatPrice(shipping.flatShippingCents, shipping.currency)}. It is free from{' '}
                  {formatPrice(shipping.calgaryFreeShippingThresholdCents, shipping.currency)} in Calgary,{' '}
                  {formatPrice(shipping.albertaFreeShippingThresholdCents, shipping.currency)} in the rest of Alberta and{' '}
                  {formatPrice(shipping.freeShippingThresholdCents, shipping.currency)} everywhere else in Canada.
                </p>
              ) : null}
              <p>
                All sales are final, unless we send you the wrong item. The{' '}
                <Link href="/legal/shipping-returns" className={linkClassName}>Shipping &amp; Returns</Link> page has the details.
              </p>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">New to Ichiban Kuji?</h2>
            <div className="mt-4 space-y-4 text-base leading-7 text-muted-foreground">
              <p>
                You buy a ticket, reveal it online, and we ship the prize you won. Our{' '}
                <Link href="/ichiban-kuji" className={linkClassName}>Ichiban Kuji guide</Link> explains prize tiers and the
                Last One Prize.
              </p>
              <p>
                For anything else, check the <Link href="/faq" className={linkClassName}>FAQ</Link> or{' '}
                <Link href="/contact" className={linkClassName}>send us a message</Link>. You can also ask us to stock a
                series you like.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
