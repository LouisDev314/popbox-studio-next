import type { CSSProperties } from 'react';
import Link from 'next/link';
import { StorefrontImage } from '@/components/ui/storefront-image';
import { buildCollectionPagePath, type TCollectionPageCard, type TCollectionPagePhoto } from '@/lib/collection-pages';
import { cn } from '@/lib/utils';

interface ICollectionPageCardsProps {
  /** `large` fits three across at every width. `small` swipes sideways until there is room for a grid. */
  layout: 'large' | 'small';
  /** Without a Featured carousel, the first row can be visible on the initial screen. */
  eagerCount?: number;
  pages: TCollectionPageCard[];
}

const LAYOUTS = {
  large: {
    image: 'aspect-square md:aspect-[3/2]',
    item: 'basis-[calc((100%-1.5rem)/3)] md:basis-[calc((100%-2rem)/3)]',
    list: 'gap-3 md:gap-4',
    sizes: '(max-width: 1535px) 32vw, 490px',
  },
  small: {
    image: 'aspect-square',
    item: 'basis-[29%] sm:basis-[21%] md:basis-[17%]',
    list: 'gap-3 lg:grid lg:grid-cols-7 lg:gap-4',
    sizes: '(max-width: 639px) 29vw, (max-width: 1023px) 20vw, (max-width: 1535px) 13vw, 200px',
  },
} as const;

// A zoomed photo shows only part of its file, so it needs a bigger one to stay sharp.
const ZOOMED_SIZES = '(max-width: 639px) 58vw, (max-width: 1023px) 40vw, 400px';

function getPhotoStyle(photo: TCollectionPagePhoto | null) {
  const focus = photo?.focus ?? '50% 50%';

  return {
    '--photo-focus': focus,
    ...(photo?.zoom ? { transform: `scale(${photo.zoom})`, transformOrigin: focus } : {}),
  } as CSSProperties;
}

/** Links to category, character and series pages, each with a photo. */
export function CollectionPageCards(props: ICollectionPageCardsProps) {
  const layout = LAYOUTS[props.layout];
  const eagerCount = props.eagerCount ?? 0;

  return (
    // The padding leaves room for a card's focus ring, which the scroll area would crop.
    <ul className={cn('surface-scrollbar -m-1 flex snap-x scroll-px-1 overflow-x-auto overscroll-x-contain p-1 pb-3', layout.list)}>
      {props.pages.map(({ name, photo, slug }, index) => (
        <li key={slug} className={cn('min-w-24 shrink-0 snap-start', layout.item)}>
          <Link
            href={buildCollectionPagePath(slug)}
            className="group block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {/* The name below says the same, so screen readers skip the photo. */}
            <div aria-hidden="true" className={cn('overflow-hidden rounded-xl border border-border/60 bg-muted', layout.image)}>
              <div className="h-full w-full" style={getPhotoStyle(photo)}>
                <StorefrontImage
                  src={photo?.url}
                  alt=""
                  label={name}
                  loading={index < eagerCount ? 'eager' : undefined}
                  revealImmediately={index < eagerCount}
                  sizes={photo?.zoom ? ZOOMED_SIZES : layout.sizes}
                  imageClassName="object-(--photo-focus) transition-transform duration-200 ease-out group-hover:scale-[1.03]"
                />
              </div>
            </div>
            <span className="mt-2 block px-0.5 text-sm font-medium leading-5 text-foreground group-hover:underline group-hover:underline-offset-3 md:text-base">
              {name}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
