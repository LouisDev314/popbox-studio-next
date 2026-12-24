import { KujiRevealOverlay, type TKujiRevealOverlayPhase } from '@/components/kuji/kuji-reveal-overlay';
import { KujiRevealVideoWarmup } from '@/components/kuji/kuji-reveal-player';
import type { TAccountReveal } from '@/hooks/use-account-reveal';

interface IAccountRevealOverlayProps {
  hasTicketsToReveal: boolean;
  /** Left out when no ticket is waiting, so the result only offers Done. */
  onRevealNext?: () => void;
  reveal: TAccountReveal;
}

function getPhase(run: TAccountReveal['run']): TKujiRevealOverlayPhase {
  if (!run?.isFilmComplete) return 'playingRevealVideo';
  if (!run.tickets) return 'waitingForRevealResult';
  return run.mode === 'all' ? 'showingAllRevealedSummary' : 'showingSingleRevealResult';
}

/** The same reveal film and result screens as the guest ticket page, for the account pages. */
export function AccountRevealOverlay({ hasTicketsToReveal, onRevealNext, reveal }: IAccountRevealOverlayProps) {
  const { close, completeFilm, run } = reveal;

  return (
    <>
      {hasTicketsToReveal ? <KujiRevealVideoWarmup /> : null}
      <KujiRevealOverlay
        currentTicket={run?.tickets?.[0] ?? null}
        hasNextTicket={Boolean(onRevealNext)}
        isOpen={run !== null}
        mode={run?.mode ?? null}
        onAdvanceToNext={onRevealNext}
        onReturnToTickets={close}
        onVideoComplete={completeFilm}
        phase={getPhase(run)}
        progressLabel={null}
        summaryTickets={run?.tickets ?? []}
      />
    </>
  );
}
