import { Sparkles } from 'lucide-react';
import { AccountTicket } from '@/components/kuji/account-ticket';
import { KujiPrizeTiles } from '@/components/kuji/kuji-prize-tiles';
import type { IAccountKujiResult } from '@/interfaces/account';

interface IAccountPrizeTileProps {
  isRevealing: boolean;
  onReveal: () => void;
  productName: string;
  result: IAccountKujiResult;
}

/** One kuji result on the account pages: a ticket to reveal, the revealed prize, or a voided ticket. */
export function AccountPrizeTile({ isRevealing, onReveal, productName, result }: IAccountPrizeTileProps) {
  const revealedPrize = result.revealedAt ? result.prize : null;
  // Shared by the ticket and its prize, so focus can return here whether or not the reveal worked.
  const tileId = `prize-result-${result.id}`;

  if (revealedPrize) {
    return (
      <KujiPrizeTiles
        compact
        gridClassName="h-full grid-cols-1 sm:grid-cols-1 lg:grid-cols-1 xl:grid-cols-1"
        items={[
          {
            id: result.id,
            prizeCode: revealedPrize.prizeCode,
            prizeTier: revealedPrize.prizeTier,
            name: revealedPrize.name,
            description: revealedPrize.description,
            imageUrl: revealedPrize.imageUrl,
            stockLabel: result.voidedAt ? `${revealedPrize.prizeCode} · Voided` : `Prize ${revealedPrize.prizeCode}`,
            stockClassName: result.voidedAt
              ? 'border-border/70 bg-background/90 text-muted-foreground'
              : undefined,
            triggerId: tileId,
          },
        ]}
      />
    );
  }

  if (result.voidedAt) {
    return (
      <article className="flex h-full min-h-36 flex-col justify-center rounded-[1.15rem] border border-border/70 bg-muted/20 p-4">
        <Sparkles className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        <p className="mt-3 text-sm font-medium">Prize unavailable</p>
        {result.voidReason ? <p className="mt-1 text-sm text-muted-foreground">{result.voidReason}</p> : null}
      </article>
    );
  }

  return <AccountTicket id={tileId} productName={productName} isRevealing={isRevealing} onReveal={onReveal} />;
}
