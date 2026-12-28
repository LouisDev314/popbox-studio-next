'use client';

import { type ReactNode, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription } from '@/components/ui/dialog';
import { SoldOutOverlay } from '@/components/ui/sold-out-overlay';
import { StorefrontImage } from '@/components/ui/storefront-image';
import {
  cn,
  getPrizeBadgeClasses,
  getPrizeBadgeLabel,
} from '@/lib/utils';

export interface IKujiPrizeTileItem {
  id: string;
  prizeCode: string;
  prizeTier: string;
  name: string;
  /** How the prize is won, when it isn't simply drawn with a ticket. */
  note?: string | null;
  description: string | null;
  imageUrl: string | null;
  isSoldOut?: boolean;
  kujiProductName?: string | null;
  stockClassName?: string;
  stockLabel?: string | null;
  /** Shown as a chip on the image when prizes from several tiers share one grid. */
  tierClassName?: string;
  tierLabel?: string | null;
  triggerId?: string;
}

interface IKujiPrizeTilesProps {
  items: IKujiPrizeTileItem[];
  compact?: boolean;
  dialogModal?: boolean;
  enableDialog?: boolean;
  /** Shown as a wide card above the grid. */
  featuredItem?: IKujiPrizeTileItem | null;
  emptyState?: ReactNode;
  gridClassName?: string;
  imageSizes?: string;
}

interface IKujiPrizeTileCardProps {
  compact: boolean;
  imageSizes: string;
  interactive: boolean;
  item: IKujiPrizeTileItem;
  onSelect: (trigger: HTMLButtonElement) => void;
}

const COMPACT_PRIZE_IMAGE_SIZES = '(max-width: 639px) 46vw, (max-width: 1023px) 31vw, (max-width: 1279px) 23vw, 214px';
const PRIZE_GRID_IMAGE_SIZES = '(max-width: 639px) calc(100vw - 80px), (max-width: 767px) calc((100vw - 128px) / 2), (max-width: 1023px) 320px, (max-width: 1279px) calc((100vw - 160px) / 3), 373px';
const FEATURED_PRIZE_IMAGE_SIZES = '(max-width: 639px) calc(100vw - 80px), (max-width: 1279px) 45vw, 480px';
const PRIZE_DIALOG_IMAGE_SIZES = '(max-width: 639px) calc(100vw - 64px), (max-width: 1023px) calc(100vw - 96px), 480px';

function KujiPrizeImage(props: {
  alt: string;
  className?: string;
  compact?: boolean;
  label: string;
  sizes: string;
  src: string | null;
}) {
  const [loadedImageRatio, setLoadedImageRatio] = useState<{
    ratio: number;
    src: string | null;
  } | null>(null);
  const imageAspectRatio = loadedImageRatio?.src === props.src ? loadedImageRatio.ratio : null;

  return (
    <div
      data-testid="kuji-prize-image-frame"
      style={imageAspectRatio ? { aspectRatio: imageAspectRatio } : undefined}
      className={cn(
        'relative mx-auto w-full',
        props.compact ? 'aspect-square' : 'aspect-[4/3]',
        props.className,
      )}
    >
      <StorefrontImage
        src={props.src}
        alt={props.alt}
        label={props.label}
        sizes={props.sizes}
        className="h-full w-full"
        imageClassName="object-contain"
        fallbackClassName={props.compact ? 'px-3 py-1.5 text-[10px]' : undefined}
        onImageLoad={(image) => {
          if (image.naturalWidth > 0 && image.naturalHeight > 0) {
            const ratio = image.naturalWidth / image.naturalHeight;

            setLoadedImageRatio((currentRatio) => {
              if (currentRatio?.src === props.src && currentRatio.ratio === ratio) {
                return currentRatio;
              }

              return {
                ratio,
                src: props.src,
              };
            });
          }
        }}
      />
    </div>
  );
}

function KujiPrizeTileCard(props: IKujiPrizeTileCardProps) {
  const isSoldOut = props.item.isSoldOut ?? false;
  const content = (
    <>
      {/* The name, tier and stock are announced from the heading below, so the picture area stays silent. */}
      <div className="relative flex w-full items-center justify-center overflow-hidden bg-muted/25" aria-hidden="true">
        <KujiPrizeImage
          src={props.item.imageUrl}
          alt={props.item.name}
          compact={props.compact}
          label={props.item.name}
          sizes={props.imageSizes}
          className={cn(
            'transition-transform duration-500 ease-out',
            props.interactive && 'group-hover:scale-[1.02]',
          )}
        />

        {isSoldOut ? <SoldOutOverlay /> : null}

        {props.item.tierLabel ? (
          <div className="absolute left-3 top-3">
            <span
              className={cn(
                'inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]',
                props.item.tierClassName ?? 'border-border/70 bg-background text-foreground',
              )}
            >
              {props.item.tierLabel}
            </span>
          </div>
        ) : null}

        {props.item.stockLabel ? (
          <div className="absolute right-3 top-3">
            <span
              className={cn(
                'inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold',
                props.item.stockClassName ?? 'border-border/70 bg-background text-muted-foreground',
              )}
            >
              {props.item.stockLabel}
            </span>
          </div>
        ) : null}
      </div>

      <div className={cn(
        'flex flex-1 flex-col text-center wrap-anywhere',
        props.compact ? 'gap-1 p-2.5 sm:p-3' : 'gap-2.5 p-4 sm:p-5',
      )}
      >
        <h3 className={cn(
          'font-semibold text-foreground',
          props.compact ? 'line-clamp-2 text-sm leading-5' : 'text-lg leading-tight',
        )}
        >
          {props.item.name}
          {props.item.tierLabel || props.item.stockLabel ? (
            <span className="sr-only">
              {[props.item.tierLabel, props.item.stockLabel].filter(Boolean).map((part) => `, ${part}`).join('')}
            </span>
          ) : null}
        </h3>

        {props.item.kujiProductName ? (
          <p className={cn(
            'text-muted-foreground',
            props.compact ? 'line-clamp-2 text-xs leading-5' : 'text-sm leading-6',
          )}
          >
            {props.item.kujiProductName}
          </p>
        ) : null}
      </div>
    </>
  );

  const className = cn(
    'group flex h-full w-full flex-col overflow-hidden border border-border/60 bg-card text-left shadow-sm transition-all duration-300 ease-out',
    props.compact
      ? 'rounded-[1.15rem]'
      : 'rounded-2xl',
    props.interactive
      ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 hover:border-primary/35 hover:shadow-md'
      : 'border-border/60',
  );

  if (!props.interactive) {
    return (
      <article className={className}>
        {content}
      </article>
    );
  }

  return (
    <button
      id={props.item.triggerId}
      type="button"
      aria-haspopup="dialog"
      className={className}
      onClick={(event) => props.onSelect(event.currentTarget)}
    >
      {content}
    </button>
  );
}

function KujiPrizeFeaturedCard(props: {
  item: IKujiPrizeTileItem;
  onSelect: (trigger: HTMLButtonElement) => void;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className="group mb-4 grid w-full cursor-pointer grid-cols-1 overflow-hidden rounded-2xl border border-primary/30 bg-card text-left shadow-sm transition-all duration-300 ease-out hover:border-primary/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
      onClick={(event) => props.onSelect(event.currentTarget)}
    >
      <div className="relative flex w-full items-center justify-center overflow-hidden bg-card" aria-hidden="true">
        <KujiPrizeImage
          src={props.item.imageUrl}
          alt={props.item.name}
          label={props.item.name}
          sizes={FEATURED_PRIZE_IMAGE_SIZES}
          className="max-h-80 transition-transform duration-500 ease-out group-hover:scale-[1.02]"
        />
        {props.item.isSoldOut ? <SoldOutOverlay /> : null}
      </div>

      <div className="flex min-w-0 flex-col items-start justify-center gap-3 p-5 wrap-anywhere sm:p-6 lg:p-8">
        {props.item.tierLabel ? (
          <span
            className={cn(
              'inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]',
              props.item.tierClassName ?? 'border-border/70 bg-background text-foreground',
            )}
          >
            {props.item.tierLabel}
          </span>
        ) : null}
        <h3 className="text-xl font-semibold leading-tight text-foreground lg:text-2xl">{props.item.name}</h3>
        {props.item.note ? (
          <p className="text-sm leading-6 text-muted-foreground">{props.item.note}</p>
        ) : null}
        {props.item.stockLabel ? (
          <p className={cn('text-sm font-semibold', props.item.isSoldOut ? 'text-muted-foreground' : 'text-primary-strong')}>
            {props.item.stockLabel}
          </p>
        ) : null}
      </div>
    </button>
  );
}

function KujiPrizeDialog(props: {
  item: IKujiPrizeTileItem;
  modal?: boolean;
  onCloseAutoFocus: (event: Event) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const badgeLabel = getPrizeBadgeLabel(props.item.prizeTier);

  return (
    <Dialog modal={props.modal} open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        title={props.item.name}
        onCloseAutoFocus={props.onCloseAutoFocus}
        className="max-w-5xl p-0"
      >
        <div className="grid max-h-[min(88vh,960px)] overflow-y-auto lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <div className="bg-background p-4 sm:p-6 lg:p-8">
            <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-muted/25">
              <KujiPrizeImage
                src={props.item.imageUrl}
                alt={props.item.name}
                label={props.item.name}
                sizes={PRIZE_DIALOG_IMAGE_SIZES}
                className="max-h-[min(72vh,44rem)]"
              />
            </div>
          </div>

          <div className="flex flex-col border-t border-border/50 p-6 sm:p-8 lg:border-l lg:border-t-0">
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={cn(
                  'inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em]',
                  getPrizeBadgeClasses(props.item.prizeTier),
                )}
              >
                {badgeLabel}
              </span>

              {props.item.stockLabel ? (
                <span
                  className={cn(
                    'inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold',
                    props.item.stockClassName ?? 'border-border/70 bg-background text-muted-foreground',
                  )}
                >
                  {props.item.stockLabel}
                </span>
              ) : null}
            </div>

            <div className="mt-5 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              {props.item.name}
            </div>

            {props.item.note ? (
              <p className="mt-4 text-sm font-medium leading-6 text-foreground">{props.item.note}</p>
            ) : null}

            <DialogDescription className={cn(
              'mt-4 max-w-2xl text-base leading-7',
              !props.item.description && 'sr-only',
            )}
            >
              {props.item.description ?? 'Prize details preview.'}
            </DialogDescription>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function KujiPrizeTiles(props: IKujiPrizeTilesProps) {
  const [selectedPrize, setSelectedPrize] = useState<IKujiPrizeTileItem | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const interactive = props.enableDialog ?? true;
  const imageSizes = props.imageSizes
    ?? (props.compact ? COMPACT_PRIZE_IMAGE_SIZES : PRIZE_GRID_IMAGE_SIZES);

  if (!props.items.length && !props.featuredItem) {
    return props.emptyState ?? null;
  }

  function selectPrize(item: IKujiPrizeTileItem, trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    setSelectedPrize(item);
    setIsDialogOpen(true);
  }

  const featuredItem = props.featuredItem;

  return (
    <>
      {featuredItem ? (
        <KujiPrizeFeaturedCard
          item={featuredItem}
          onSelect={(trigger) => selectPrize(featuredItem, trigger)}
        />
      ) : null}

      <div
        className={cn(
          'grid gap-4',
          props.compact
            ? 'grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
          props.gridClassName,
        )}
      >
        {props.items.map((item) => (
          <KujiPrizeTileCard
            key={item.id}
            compact={props.compact ?? false}
            imageSizes={imageSizes}
            interactive={interactive}
            item={item}
            onSelect={(trigger) => selectPrize(item, trigger)}
          />
        ))}
      </div>

      {selectedPrize ? (
        <KujiPrizeDialog
          modal={props.dialogModal}
          open={isDialogOpen}
          item={selectedPrize}
          onOpenChange={setIsDialogOpen}
          onCloseAutoFocus={(event) => {
            const trigger = triggerRef.current;
            if (!trigger?.isConnected) return;
            if (props.dialogModal === false && document.activeElement !== document.body) return;

            event.preventDefault();
            trigger.focus({ preventScroll: true });
          }}
        />
      ) : null}
    </>
  );
}
