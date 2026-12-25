import type { Metadata } from 'next';
import Link from 'next/link';
import { KujiPrizeTrio } from '@/components/kuji/kuji-prize-trio';
import { ProductGridDense } from '@/components/product/product-grid-dense';
import { Button } from '@/components/ui/button';
import { getPublicProductsPage } from '@/lib/api/public-storefront';
import { createPageMetadata } from '@/lib/seo';

const PAGE_TITLE = 'What Is Ichiban Kuji? How It Works';
const PAGE_DESCRIPTION =
  'Ichiban Kuji (一番くじ) is a prize draw from Japan where every ticket wins. See how tickets, prize tiers and the Last One Prize work, and how to buy in Canada.';
const CURRENT_KUJI_COUNT = 4;

const howItWorks = [
  {
    step: '01',
    title: 'Choose a release',
    description:
      'Each Kuji release has its own prize list, split into tiers from big figures (Prize A) down to smaller merch. Every product page shows the full list and how many of each prize are left.',
  },
  {
    step: '02',
    title: 'Buy tickets',
    description:
      'One ticket is one draw, and every draw wins a prize. You choose how many tickets to buy, not which prize you get: each ticket draws at random from the prizes still left.',
  },
  {
    step: '03',
    title: 'Reveal your prizes online',
    description:
      'After payment, open your tickets online to see what you won. Your prizes then ship to you with the rest of your order.',
  },
  {
    step: '04',
    title: 'The Last One Prize',
    description:
      'Many releases include a special Last One Prize. It goes to whoever buys the final ticket of the set, on top of that ticket\'s own prize.',
  },
];

const goodToKnow = [
  'Results are random, so Kuji tickets are final sale.',
  'Prizes ship anywhere in Canada with your order.',
  'Your draws stay in your order details, and in Kuji History when you\'re signed in.',
];

const questions = [
  {
    question: 'What does 一番くじ mean?',
    answer:
      '一番 (ichiban) means “number one” and くじ (kuji) means a lottery or draw. In Chinese it is usually called 一番賞. In English, both are simply called Ichiban Kuji.',
  },
  {
    question: 'Are all kuji Ichiban Kuji?',
    answer:
      'No. Ichiban Kuji is the brand run by Bandai Spirits. Other companies make their own, such as SEGA Lucky Kuji. They work much the same way: one ticket, one prize.',
  },
  {
    question: 'How much does a ticket cost?',
    answer:
      'Each release sets its own ticket price, shown on its page. Shipping is added at checkout, and one order can mix tickets with other merch.',
  },
  {
    question: 'Can I buy Ichiban Kuji in Canada?',
    answer:
      'Yes. PopBox Studio sells tickets online and ships the prizes from Calgary to every province and territory.',
  },
];

export const metadata: Metadata = createPageMetadata({
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  path: '/ichiban-kuji',
});

export default async function IchibanKujiPage() {
  // The guide still works without this row, so a failed request only hides it.
  const kujiPage = await getPublicProductsPage({ type: 'kuji' }).catch(() => null);
  const currentKuji = (kujiPage?.items ?? []).filter((product) => !product.isSoldOut).slice(0, CURRENT_KUJI_COUNT);

  return (
    <div className="bg-background">
      <section className="border-b border-border/60">
        <div className="container mx-auto px-4 py-10 sm:px-6 sm:py-12 lg:px-8 lg:py-16">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center lg:gap-12">
            <div className="max-w-xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-muted-foreground">
                Ichiban Kuji guide
              </p>
              <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl lg:text-[3.25rem] lg:leading-[1.02]">
                What is Ichiban Kuji <span className="inline-block">(一番くじ)?</span>
              </h1>
              <p className="mt-4 max-w-lg text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
                A ticket-based prize draw from Japan.
              </p>

              <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
                <li>Every ticket wins a prize.</li>
                <li>Each release has its own prize tiers.</li>
                <li>You buy a draw, not a chosen prize.</li>
              </ul>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" className="rounded-full px-[28px]">
                  <Link href="/products?type=kuji">Browse Kuji releases</Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="rounded-full px-[28px]">
                  <Link href="/products">Browse all products</Link>
                </Button>
              </div>
            </div>

            <figure className="rounded-[1.75rem] bg-kuji-sakura p-2.5 sm:p-3">
              <div className="kuji-ticket-panel px-7 py-7 sm:px-12 sm:py-10">
                <KujiPrizeTrio
                  alt="Chiikawa, Hachiware and Usagi ice-cream plushies"
                  priority
                  sizes="(max-width: 639px) calc(100vw - 110px), (max-width: 1023px) calc(100vw - 170px), 50vw"
                />
                <figcaption className="mt-4 text-center text-xs leading-5 text-muted-foreground sm:text-sm">
                  Prizes A, B and C from Ichiban Kuji Chiikawa: Sweets Shop
                </figcaption>
              </div>
            </figure>
          </div>
        </div>
      </section>

      <section className="mx-auto py-12 bg-muted/20">
        <div className="flex px-8 justify-center gap-8">
          <div className="space-y-7">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.24em] text-muted-foreground">
              How it works
            </h2>
            {howItWorks.map((item) => (
              <div
                key={item.step}
                className="grid gap-3 border-t border-border/70 pt-5 sm:grid-cols-[44px_minmax(0,1fr)] sm:gap-5"
              >
                <p className="text-xs font-semibold tracking-[0.22em] text-primary-strong">{item.step}</p>
                <div>
                  <h3 className="text-lg font-semibold tracking-tight text-foreground">{item.title}</h3>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}

            <div className="border-t border-border/70 pt-5">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">Good to know</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
                {goodToKnow.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                More questions? See the{' '}
                <Link href="/faq" className="font-medium text-foreground underline-offset-4 hover:underline">FAQ</Link>
                {' '}or{' '}
                <Link href="/legal/shipping-returns" className="font-medium text-foreground underline-offset-4 hover:underline">
                  Shipping &amp; Returns
                </Link>
                .
              </p>
            </div>

          </div>
        </div>
      </section>

      <section className="container mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">Common questions</h2>
        <dl className="mt-6 space-y-6">
          {questions.map((item) => (
            <div key={item.question} className="border-t border-border/70 pt-5">
              <dt className="text-lg font-semibold tracking-tight text-foreground">{item.question}</dt>
              <dd className="mt-2 break-keep text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">{item.answer}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="container mx-auto px-4 pb-16 sm:px-6 lg:px-8">
        {currentKuji.length > 0 ? (
          <>
            <h2 className="mb-6 text-2xl font-semibold tracking-tight text-foreground">Kuji you can draw now</h2>
            <ProductGridDense
              products={currentKuji}
              priorityCount={0}
              list={{ id: 'kuji_guide', name: 'Kuji guide' }}
            />
          </>
        ) : null}
        <div className="mt-8 flex justify-center">
          <Button asChild size="lg" className="w-full rounded-full px-7 sm:w-auto">
            <Link href="/products?type=kuji">Browse all Kuji releases</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
