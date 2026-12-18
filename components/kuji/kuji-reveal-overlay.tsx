'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { type ReactNode, useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StorefrontImage } from '@/components/ui/storefront-image';
import { KujiPrizeTiles, type IKujiPrizeTileItem } from '@/components/kuji/kuji-prize-tiles';
import { KujiRevealPlayer } from '@/components/kuji/kuji-reveal-player';
import { getPrizeTierLabel } from '@/lib/kuji-prize-codes';
import { cn } from '@/lib/utils';
import type { IOrderTicket } from '@/interfaces/order';

export type TKujiRevealOverlayPhase =
  | 'playingRevealVideo'
  | 'waitingForRevealResult'
  | 'showingSingleRevealResult'
  | 'showingAllRevealedSummary';

export type TKujiRevealOverlayMode = 'all' | 'single';

interface IKujiRevealOverlayProps {
  currentTicket: IOrderTicket | null;
  hasNextTicket: boolean;
  isOpen: boolean;
  mode: TKujiRevealOverlayMode | null;
  onAdvanceToNext: () => void;
  onReturnToTickets: () => void;
  onVideoComplete: () => void;
  phase: TKujiRevealOverlayPhase;
  progressLabel: string | null;
  summaryTickets: IOrderTicket[];
}

function OverlayAtmosphere(props: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'relative flex h-dvh w-full flex-col overflow-x-hidden bg-[linear-gradient(180deg,#faf8f3_0%,#f6f3ec_48%,#f3efe6_100%)] text-foreground',
        'before:absolute before:-left-24 before:top-12 before:h-64 before:w-64 before:rounded-full before:bg-primary/10 before:blur-3xl before:content-[\'\']',
        'after:absolute after:-right-20 after:bottom-12 after:h-72 after:w-72 after:rounded-full after:bg-sky-200/30 after:blur-3xl after:content-[\'\']',
        props.className,
      )}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.8),_transparent_56%)]" />
      <div className="relative z-10 flex h-full min-h-0 flex-1 flex-col">
        {props.children}
      </div>
    </div>
  );
}

function getRevealedPrizeLabel(ticket: IOrderTicket) {
  return `${getPrizeTierLabel(ticket.prize?.prizeTier)}: ${ticket.prize?.name ?? 'Prize revealed'}`;
}

// The dialog's accessible name follows the moment, so a screen reader hears what is on screen.
function getRevealDialogTitle(props: IKujiRevealOverlayProps) {
  switch (props.phase) {
    case 'playingRevealVideo':
      return 'Revealing your ticket';
    case 'waitingForRevealResult':
      return props.mode === 'all' ? 'Waiting for your draw results' : 'Waiting for your draw result';
    case 'showingSingleRevealResult':
      return props.currentTicket ? `You won ${getRevealedPrizeLabel(props.currentTicket)}` : 'Your result';
    case 'showingAllRevealedSummary':
      return 'Your prizes';
    default:
      return 'Ticket reveal';
  }
}

// A single result is read from its focused headline; this only adds what the summary headline doesn't say.
function getRevealAnnouncement(props: IKujiRevealOverlayProps) {
  if (props.phase === 'showingAllRevealedSummary') {
    const count = props.summaryTickets.filter((ticket) => ticket.prize).length;
    return `All tickets revealed. ${count} ${count === 1 ? 'prize' : 'prizes'}.`;
  }

  return '';
}

/** Moves focus to the result headline when a result appears, so keyboard and screen reader users start there. */
function useFocusOnShow<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [key]);

  return ref;
}

function buildSummaryPrizeTiles(tickets: IOrderTicket[]): IKujiPrizeTileItem[] {
  return tickets.flatMap((ticket) => {
    if (!ticket.prize) {
      return [];
    }

    return [{
      description: ticket.prize.description,
      id: ticket.id,
      imageUrl: ticket.prize.imageUrl,
      kujiProductName: ticket.kujiProduct.name,
      name: ticket.prize.name,
      prizeCode: ticket.prize.prizeCode,
      prizeTier: ticket.prize.prizeTier,
    }];
  });
}

function KujiRevealVideoView(props: {
  onVideoComplete: () => void;
}) {
  // The film opens in a warm greige studio and ends on this overlay's cream gradient, so the
  // background matches the first frame while the video loads and the result view continues the last.
  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#b49d90]">
      <KujiRevealPlayer onComplete={props.onVideoComplete} />
    </div>
  );
}

function KujiRevealWaitingView(props: {
  mode: TKujiRevealOverlayMode | null;
}) {
  return (
    <OverlayAtmosphere className="before:bg-primary/8 after:bg-sky-200/20">
      <div className="flex h-full min-h-0 flex-1 items-center justify-center px-6">
        <div className="w-full max-w-sm text-center">
          <div className="mx-auto rounded-[2rem] border border-border/70 bg-background/88 px-6 py-8 shadow-[0_32px_90px_-40px_rgba(15,23,42,0.22)] backdrop-blur-md">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-border/70 bg-background shadow-sm">
              <Loader2 className="h-7 w-7 animate-spin text-foreground" />
            </div>

            <div className="mt-5 space-y-2">
              <p className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {props.mode === 'all' ? 'Preparing your results' : 'Preparing your result'}
              </p>

              <p className="mx-auto max-w-xs text-sm leading-6 text-muted-foreground sm:text-base">
                Your draw is still processing. It’ll appear here shortly.
              </p>
            </div>

            <div className="mt-5 flex items-center justify-center">
              <span className="inline-flex rounded-full border border-border/70 bg-muted/50 px-3 py-1 text-xs font-semibold tracking-[0.18em] text-foreground/80 uppercase">
            Processing
              </span>
            </div>
          </div>
        </div>
      </div>
    </OverlayAtmosphere>
  );
}

function KujiSingleRevealResultView(props: {
  hasNextTicket: boolean;
  onAdvanceToNext: () => void;
  onReturnToTickets: () => void;
  progressLabel: string | null;
  ticket: IOrderTicket;
}) {
  const prizeName = props.ticket.prize?.name ?? 'Prize revealed';
  const prizeTierLabel = getPrizeTierLabel(props.ticket.prize?.prizeTier);
  const primaryActionLabel = props.hasNextTicket ? 'Reveal Next' : 'View Results';
  const headingRef = useFocusOnShow<HTMLHeadingElement>(props.ticket.id);

  return (
    <OverlayAtmosphere>
      <div className="flex h-full min-h-0 flex-col items-center justify-between overflow-y-auto px-5 pb-12 pt-12 sm:px-8 sm:pb-20 sm:pt-14">
        <div className="w-full max-w-sm space-y-4 text-center sm:max-w-md">
          <h2 ref={headingRef} tabIndex={-1} className="text-4xl font-semibold tracking-tight text-foreground outline-none sm:text-5xl">
            Congratulations
            <span className="sr-only">, you won {prizeTierLabel}: {prizeName}</span>
          </h2>
          <p className="text-lg font-semibold text-muted-foreground" aria-hidden="true">
            {prizeTierLabel} · {prizeName}
          </p>
          <div className="flex items-center justify-center gap-2">
            <span className="inline-flex rounded-full border border-border/70 bg-background/75 px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-foreground/78 shadow-sm">
              {prizeTierLabel}
            </span>
            {props.progressLabel ? (
              <span className="inline-flex rounded-full border border-border/70 bg-background/75 px-3 py-1 text-xs font-semibold text-muted-foreground shadow-sm">
                {props.progressLabel}
              </span>
            ) : null}
          </div>
        </div>

        <div className="w-full max-w-sm py-8 sm:max-w-md">
          <div className="mx-auto aspect-square w-full max-w-[22rem] overflow-hidden rounded-[2rem] border border-border/70 bg-background/70 p-4 shadow-[0_32px_90px_-40px_rgba(15,23,42,0.35)] backdrop-blur-sm">
            <StorefrontImage
              src={props.ticket.prize?.imageUrl}
              alt={prizeName}
              label={prizeName}
              className="h-full w-full overflow-hidden rounded-[1.5rem]"
              sizes="(max-width: 640px) calc(100vw - 2.5rem), 22rem"
              imageClassName="h-full w-full"
              priority
            />
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-md gap-3 px-4">
          <Button
            type="button"
            variant="outline"
            onClick={props.onReturnToTickets}
            className="h-12 min-w-0 flex-1 rounded-full px-6 text-sm font-semibold sm:text-base"
          >
            <span className="truncate">Back to tickets</span>
          </Button>

          <Button
            type="button"
            onClick={props.onAdvanceToNext}
            className="h-12 min-w-0 flex-1 rounded-full px-6 text-sm font-semibold shadow-[0_20px_55px_-30px_rgba(15,23,42,0.45)] sm:h-13 sm:text-base"
          >
            <span className="truncate">{primaryActionLabel}</span>
          </Button>
        </div>
      </div>
    </OverlayAtmosphere>
  );
}

function KujiAllPrizesSummaryView(props: {
  onReturnToTickets: () => void;
  tickets: IOrderTicket[];
}) {
  const prizeTiles = buildSummaryPrizeTiles(props.tickets);
  const headingRef = useFocusOnShow<HTMLHeadingElement>('summary');

  return (
    <OverlayAtmosphere>
      <div className="flex h-full min-h-0 flex-1 flex-col px-4 pb-4 pt-8 sm:px-6 sm:pb-6 sm:pt-10">
        <h2 ref={headingRef} tabIndex={-1} className="mt-3 text-center pb-5 text-4xl font-semibold tracking-tight text-foreground outline-none sm:text-5xl">
          Congratulations
        </h2>

        <div className="min-h-0 flex-1 overflow-y-auto pb-4">
          <div className="mx-auto w-full max-w-5xl px-1 sm:px-2">
            <KujiPrizeTiles
              compact
              enableDialog={false}
              dialogModal={false}
              items={prizeTiles}
              emptyState={(
                <div className="flex min-h-56 items-center justify-center rounded-[1.25rem] border border-dashed border-border/70 bg-muted/20 px-6 text-center text-sm text-muted-foreground sm:text-base">
                  Summarizing your ticket result. You can return now, and the updated prize list will remain on the tickets page.
                </div>
              )}
            />
          </div>
        </div>

        <div
          className="shrink-0 pt-2"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.5rem)' }}
        >
          <div className="mx-auto w-full max-w-sm">
            <Button
              type="button"
              onClick={props.onReturnToTickets}
              className="h-13 w-full rounded-full px-6 text-base font-semibold shadow-[0_20px_55px_-30px_rgba(15,23,42,0.45)]"
            >
              Return
            </Button>
          </div>
        </div>
      </div>
    </OverlayAtmosphere>
  );
}

export function KujiRevealOverlay(props: IKujiRevealOverlayProps) {
  return (
    <DialogPrimitive.Root open={props.isOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-foreground/18 backdrop-blur-md" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[81] outline-none"
          onEscapeKeyDown={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
        >
          <DialogPrimitive.Title className="sr-only">
            {getRevealDialogTitle(props)}
          </DialogPrimitive.Title>
          <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {getRevealAnnouncement(props)}
          </p>

          {props.phase === 'playingRevealVideo' ? (
            <KujiRevealVideoView onVideoComplete={props.onVideoComplete} />
          ) : null}

          {props.phase === 'waitingForRevealResult' ? (
            <KujiRevealWaitingView mode={props.mode} />
          ) : null}

          {props.phase === 'showingSingleRevealResult' && props.currentTicket ? (
            <KujiSingleRevealResultView
              hasNextTicket={props.hasNextTicket}
              onAdvanceToNext={props.onAdvanceToNext}
              onReturnToTickets={props.onReturnToTickets}
              progressLabel={props.progressLabel}
              ticket={props.currentTicket}
            />
          ) : null}

          {props.phase === 'showingAllRevealedSummary' ? (
            <KujiAllPrizesSummaryView
              onReturnToTickets={props.onReturnToTickets}
              tickets={props.summaryTickets}
            />
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
