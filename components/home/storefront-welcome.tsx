import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { StorefrontWelcomeGate } from '@/components/home/storefront-welcome-gate';

// A slim invite below the products: shopping comes first, and an account is never needed to buy.
export function StorefrontWelcome() {
  return (
    <StorefrontWelcomeGate>
      <section
        aria-labelledby="storefront-welcome-heading"
        className="container mx-auto px-4 pb-14 sm:px-6 md:pb-16 lg:px-8"
      >
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 border-y border-border/70 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
          <div>
            <h2 id="storefront-welcome-heading" className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
              Create a free account
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Track orders, keep your Kuji history, save your wishlist and check out faster.
            </p>
          </div>
          <Button asChild className="h-11 w-full shrink-0 rounded-full px-6 font-semibold sm:w-auto">
            <Link href="/account/sign-up">Create Account</Link>
          </Button>
        </div>
      </section>
    </StorefrontWelcomeGate>
  );
}
