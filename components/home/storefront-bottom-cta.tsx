import Image from 'next/image';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export function StorefrontBottomCta() {
  return (
    <section className="mx-auto w-full pt-2">
      <div className="border border-border/70 bg-card px-6 py-18 text-center sm:px-10 sm:py-14 lg:px-16 lg:py-16">
        <div className="mx-auto max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Looking for something specific?
          </h2>
          <p className="mt-4 text-base leading-7 text-muted-foreground sm:text-lg">
            From everyday anime favorites to rare finds, we help you track down pieces from Japan and beyond.
          </p>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button asChild className="h-12 w-36 rounded-2xl px-8 text-base font-semibold sm:w-auto sm:min-w-44">
            <Link href="/contact">Contact Us</Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="h-12 w-40 rounded-2xl border-border/80 bg-background text-base font-semibold text-foreground hover:bg-muted/45 sm:w-auto sm:min-w-44"
          >
            <Link href="/products">Browse All</Link>
          </Button>
        </div>
      </div>

      {/* Clipped at the bottom only: the box stands on that edge while its tickets pop out of the top. */}
      <div className="relative bg-white [clip-path:inset(-4rem_0_0_0)]">
        <div aria-hidden="true" className="kuji-waves absolute inset-0 opacity-50" />
        <div className="relative mx-auto grid max-w-6xl gap-8 px-6 pt-12 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:gap-10 sm:px-8 sm:pt-0 lg:px-10">
          <div className="sm:self-center sm:py-14">
            <h2 className="text-3xl font-bold leading-[1.05] tracking-tight text-kuji-raspberry-deep sm:text-4xl lg:text-5xl">
              Every ticket wins a prize.
            </h2>
            <p className="mt-4 max-w-md text-base leading-7 text-pretty text-foreground sm:text-lg">
              See what’s left in every Kuji before you draw. Reveal online, and we ship your prizes anywhere in Canada.
            </p>
            <Button
              asChild
              className="mt-7 h-12 rounded-2xl bg-kuji-raspberry px-8 text-base font-semibold text-kuji-ivory hover:bg-kuji-raspberry-deep"
            >
              <Link href="/products?type=kuji">Browse Kuji</Link>
            </Button>
          </div>

          <Image
            src="/popbox-kuji-box.webp"
            alt="PopBox Studio Kuji box filled with tickets"
            width={820}
            height={1037}
            sizes="(max-width: 639px) 260px, (max-width: 1023px) 280px, 340px"
            className="mx-auto -mb-7 h-auto w-65 sm:-mt-10 sm:w-70 lg:-mb-8 lg:w-85"
          />
        </div>
      </div>
    </section>
  );
}
