import Link from 'next/link';
import { cn } from '@/lib/utils';
import type { TBreadcrumbItem } from '@/lib/seo';

/** Shows where a page sits in the store. The last item is the page itself. */
export function Breadcrumbs(props: { className?: string; items: TBreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className={cn('text-sm text-muted-foreground', props.className)}>
      <ol className="flex min-w-0 items-center gap-2">
        {props.items.map((item, index) => {
          const isCurrentPage = index === props.items.length - 1;

          return (
            <li key={item.path} className={cn('flex items-center gap-2', isCurrentPage ? 'min-w-0' : 'shrink-0')}>
              {index > 0 ? <span aria-hidden="true" className="text-muted-foreground/60">/</span> : null}
              {isCurrentPage ? (
                <span aria-current="page" className="truncate text-foreground">{item.name}</span>
              ) : (
                <Link
                  href={item.path}
                  className="rounded-sm py-1 underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {item.name}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
