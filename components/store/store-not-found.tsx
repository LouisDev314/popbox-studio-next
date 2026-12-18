import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Branded 404 body: mirrors the store error page so a dead link still feels like PopBox Studio. */
export function StoreNotFound() {
  return (
    <div className="container mx-auto flex min-h-[60vh] w-full items-center px-4 py-16 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-2xl rounded-4xl border border-border/70 bg-card px-6 py-14 text-center shadow-sm sm:px-8">
        <SearchX aria-hidden="true" className="mx-auto size-10 text-primary" />
        <h1 className="mt-5 text-2xl font-bold text-foreground">We couldn’t find that page</h1>
        <p className="mt-3 text-base text-muted-foreground">
          The link may be out of date, or the item is no longer listed.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild className="rounded-full px-6">
            <Link href="/products">Browse products</Link>
          </Button>
          <Button asChild variant="outline" className="rounded-full px-6">
            <Link href="/">Back to home</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
