import Link from 'next/link';
import { ProductGridDense } from '@/components/product/product-grid-dense';
import { IProductCard } from '@/interfaces/product';
import { cn } from '@/lib/utils';

interface IHomeProductSectionProps {
  listId?: string;
  title: string;
  products: IProductCard[];
  viewAllHref: string;
  limit: number;
  className?: string;
  headerClassName?: string;
  revealImmediatelyCount?: number;
}

export function HomeProductSection(props: IHomeProductSectionProps) {
  if (props.products.length === 0) {
    return null;
  }

  const previewProducts = props.products.slice(0, props.limit);

  return (
    <section className={cn('mb-14 md:mb-16', props.className)}>
      <div className={cn('mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 sm:mb-6', props.headerClassName)}>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-4xl">{props.title}</h2>
        <Link
          href={props.viewAllHref}
          className="whitespace-nowrap text-sm underline underline-offset-3 font-medium transition-colors hover:text-foreground"
        >
          View All
        </Link>
      </div>

      <ProductGridDense
        products={previewProducts}
        priorityCount={0}
        revealImmediatelyCount={props.revealImmediatelyCount}
        list={{ id: props.listId ?? 'home_products', name: props.title }}
      />
    </section>
  );
}
