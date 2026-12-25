import Link from 'next/link';
import { buildCollectionPagePath, type TCollectionPage } from '@/lib/collection-pages';
import { cn } from '@/lib/utils';

/** Links to collection, character, series and brand pages. */
export function CollectionPageLinks(props: { className?: string; pages: TCollectionPage[] }) {
  return (
    <ul className={cn('flex flex-wrap gap-2 sm:gap-3', props.className)}>
      {props.pages.map((page) => (
        <li key={page.slug} className="max-w-full">
          <Link
            href={buildCollectionPagePath(page.slug)}
            className="inline-flex min-h-11 max-w-full items-center rounded-full border border-border/70 bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:border-primary/30 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {page.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
