'use client';

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import Image from 'next/image';
import { Sparkles } from 'lucide-react';
import { KujiPeel } from '@/components/kuji/kuji-peel';
import { Skeleton } from '@/components/ui/skeleton';
import { IOrderTicket } from '@/interfaces/order';
import { getPrizeTierLabel } from '@/lib/kuji-prize-codes';
import { cn } from '@/lib/utils';

interface ITicketRevealCardProps {
  ticket: IOrderTicket;
  onReveal: (id: string, focusTarget?: HTMLElement | null) => void;
  isRevealing: boolean;
  priority?: boolean;
}

const TICKET_SHAPE_CLASS = 'rounded-2xl';
const TICKET_IMAGE_SIZES = '(max-width: 639px) calc(100vw - 32px), (max-width: 1023px) 608px, (max-width: 1151px) 48vw, (max-width: 1279px) 548px, 358px';

function getTicketRootClassName(isRevealed: boolean, isRevealing: boolean) {
  return cn(
    'group relative w-full overflow-visible bg-transparent [filter:drop-shadow(0_12px_16px_rgba(110,30,60,0.2))] transition-all duration-500 ease-out',
    'aspect-[1200/615]',
    !isRevealed && !isRevealing && 'hover:-translate-y-[3px] hover:scale-[1.02] hover:[filter:drop-shadow(0_18px_22px_rgba(110,30,60,0.26))]',
    isRevealing && 'pointer-events-none scale-[1.02]',
  );
}

/** The printed ticket with its corner peeled up. Needs an @container parent, and --peel for the size of the peel. */
export function TicketPrint(props: { underneath?: ReactNode; priority?: boolean; imageSizes?: string }) {
  const [isTicketImageLoaded, setIsTicketImageLoaded] = useState(false);
  const [hasTicketImageError, setHasTicketImageError] = useState(false);
  const ticketImageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const image = ticketImageRef.current;
    let isMounted = true;

    queueMicrotask(() => {
      if (isMounted && image?.complete && image.naturalWidth > 0) {
        setIsTicketImageLoaded(true);
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <KujiPeel className="h-full rounded-[inherit]" underneath={props.underneath}>
      <div className="absolute inset-0 bg-kuji-ivory" />
      {!isTicketImageLoaded && !hasTicketImageError ? (
        <Skeleton
          aria-hidden="true"
          data-testid="ticket-image-skeleton"
          className="absolute inset-0 h-full w-full rounded-none bg-muted/60"
        />
      ) : null}
      {!hasTicketImageError ? (
        <Image
          ref={ticketImageRef}
          src="/kuji-ticket-corner.webp"
          alt=""
          fill
          fetchPriority={props.priority ? 'high' : undefined}
          loading={props.priority ? 'eager' : undefined}
          priority={props.priority ?? false}
          sizes={props.imageSizes ?? TICKET_IMAGE_SIZES}
          className={cn(
            'object-cover object-center transition-opacity duration-700 ease-out',
            isTicketImageLoaded ? 'opacity-100' : 'opacity-0',
          )}
          onError={() => setHasTicketImageError(true)}
          onLoad={() => setIsTicketImageLoaded(true)}
        />
      ) : null}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-[-24%] left-[-35%] w-[18%] -skew-x-12 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.42),transparent)] opacity-0 motion-safe:animate-[ticket-shine-sweep_5.4s_ease-in-out_infinite] motion-reduce:hidden"
      />
    </KujiPeel>
  );
}

/** The front: the whole ticket is the reveal button. */
function TicketFront(props: {
  ariaLabel: string;
  isRevealing: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  priority?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn(
        TICKET_SHAPE_CLASS,
        'block h-full w-full cursor-pointer appearance-none border-0 bg-transparent p-0 text-left',
        props.isRevealing ? '[--peel:34cqw]' : '[--peel:26cqw] group-hover:[--peel:30cqw] focus-visible:[--peel:30cqw]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kuji-raspberry focus-visible:ring-offset-2 focus-visible:ring-offset-background',
      )}
      onClick={props.onClick}
      aria-label={props.ariaLabel}
      aria-disabled={props.isRevealing ? true : undefined}
      disabled={props.isRevealing}
    >
      <TicketPrint
        priority={props.priority}
        underneath={props.isRevealing ? null : (
          <span className="absolute bottom-[3.2cqw] right-[4cqw] whitespace-nowrap text-[clamp(0.75rem,3.1cqw,1.125rem)] font-semibold leading-tight">
            <span className="pointer-fine:hidden">Tap to reveal</span>
            <span className="hidden pointer-fine:inline">Click to reveal</span>
          </span>
        )}
      />
    </button>
  );
}

/** The back: the opened ticket, with the prize where the logo was. */
function TicketBack(props: { tierLabel: string; prizeName: string }) {
  return (
    <div className={cn(TICKET_SHAPE_CLASS, 'h-full w-full bg-kuji-sakura p-2')}>
      <div className="kuji-ticket-panel flex h-full flex-col items-center justify-center px-8 text-center">
        <p className="text-sm font-semibold text-kuji-raspberry">{props.tierLabel}</p>
        <h3 className="mt-1 line-clamp-3 text-lg font-bold leading-tight text-foreground sm:text-xl xl:text-lg">
          {props.prizeName}
        </h3>
      </div>
    </div>
  );
}

export function TicketRevealCard(props: ITicketRevealCardProps) {
  const isRevealed = Boolean(props.ticket.revealedAt);
  const prize = isRevealed ? props.ticket.prize : null;

  return (
    <div
      className={getTicketRootClassName(isRevealed, props.isRevealing)}
      style={{ perspective: '1000px' }}
      data-ticket-shape="kuji-ticket"
      data-ticket-state={isRevealed ? 'revealed' : 'unrevealed'}
    >
      <div
        className={cn(
          'absolute inset-0 h-full w-full transition-transform duration-1000 preserve-3d',
          isRevealed && 'transform-[rotateY(180deg)]',
        )}
      >
        {/* Only the face that is showing is exposed: a flipped card must not read out (or focus) its hidden side. */}
        <div className="@container absolute inset-0 backface-hidden" aria-hidden={isRevealed || undefined} inert={isRevealed}>
          <TicketFront
            ariaLabel={`Reveal ticket for ${props.ticket.kujiProduct.name}`}
            isRevealing={props.isRevealing}
            onClick={(event) => props.onReveal(props.ticket.id, event.currentTarget)}
            priority={props.priority}
          />

          {props.isRevealing ? (
            <div
              className={cn(
                TICKET_SHAPE_CLASS,
                'absolute inset-0 z-20 flex items-center justify-center bg-background/28 backdrop-blur-[1px]',
              )}
            >
              <div className="rounded-full bg-background/88 p-4 shadow-lg">
                <Sparkles className="h-8 w-8 animate-pulse text-kuji-raspberry" />
              </div>
            </div>
          ) : null}
        </div>

        <div className="absolute inset-0 backface-hidden [transform:rotateY(180deg)]" aria-hidden={!isRevealed || undefined}>
          <TicketBack
            tierLabel={prize ? getPrizeTierLabel(prize.prizeTier) : 'Prize revealed'}
            prizeName={prize?.name ?? 'Prize revealed'}
          />
        </div>
      </div>
    </div>
  );
}
