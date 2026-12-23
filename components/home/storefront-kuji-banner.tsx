import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { KujiPeel } from '@/components/kuji/kuji-peel';
import { KujiPrizeTrio } from '@/components/kuji/kuji-prize-trio';

/** The explainer link, built as a PopBox kuji ticket: "How it works" is printed under the peeled corner. */
export function StorefrontKujiBanner() {
  return (
    <section className="container mx-auto px-4 mb-16 xl:mb-14 sm:px-6 lg:px-8">
      <Link
        href="/ichiban-kuji"
        className="mx-auto block w-full max-w-3xl rounded-[1.25rem] [--peel:5.75rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 md:[--peel:8rem] md:hover:[--peel:9rem] md:focus-visible:[--peel:9rem]"
      >
        <KujiPeel
          className="rounded-[inherit]"
          underneath={(
            <span className="absolute bottom-3 right-3.5 flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold leading-tight md:bottom-4 md:right-5 md:text-base">
              How it works
              <ArrowRight aria-hidden="true" className="hidden size-4 md:block" />
            </span>
          )}
        >
          <div className="bg-kuji-sakura p-2 md:p-2.5">
            <div className="kuji-ticket-panel grid items-center gap-4 px-6 pb-10 pt-6 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] md:gap-6 md:py-7 md:pl-8 md:pr-52">
              <div>
                <h2 className="text-2xl font-bold leading-[1.1] tracking-tight text-kuji-raspberry-deep">
                  What is Ichiban Kuji?
                </h2>
                <p className="mt-2 text-sm leading-6 text-pretty text-foreground/80">
                  A prize draw from Japan. Every ticket wins a prize, from big plushies to small charms.
                </p>
              </div>
              {/* On phones the prizes sit beside the peeled corner. */}
              <div className="mr-24 md:mr-0">
                <KujiPrizeTrio alt="" sizes="(max-width: 767px) calc(100vw - 180px), 290px" />
              </div>
            </div>
          </div>
        </KujiPeel>
      </Link>
    </section>
  );
}
