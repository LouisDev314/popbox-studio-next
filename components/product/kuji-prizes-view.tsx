'use client';

import { Tickets } from 'lucide-react';
import { KujiPrizeTiles, type IKujiPrizeTileItem } from '@/components/kuji/kuji-prize-tiles';
import { IKujiPrize } from '@/interfaces/product';
import {
  getPrizeBadgeClasses,
  getPrizeStockClasses,
} from '@/lib/utils';
import {
  formatKujiPrizeQuantity,
  getPrizeTierLabel,
  groupKujiPrizesByTier,
  isLastOnePrizeTier,
} from '@/lib/kuji-prize-codes';
import { getKujiTicketSummary } from '@/utils/product-stock';

interface IKujiPrizesViewProps {
  prizes: IKujiPrize[];
}

function toPrizeTile(prize: IKujiPrize): IKujiPrizeTileItem {
  return {
    id: prize.id,
    prizeCode: prize.prizeCode,
    prizeTier: prize.prizeTier,
    name: prize.name,
    description: prize.description,
    imageUrl: prize.imageUrl,
    isSoldOut: prize.remainingQuantity <= 0,
    stockClassName: getPrizeStockClasses(prize.remainingQuantity),
    stockLabel: formatKujiPrizeQuantity(prize.remainingQuantity, prize.initialQuantity),
    tierClassName: getPrizeBadgeClasses(prize.prizeTier),
    tierLabel: getPrizeTierLabel(prize.prizeTier),
  };
}

/** No ticket draws the Last One Prize, so its card shows the rule and the tickets left instead of "1 of 1 left". */
function toLastOneTile(prize: IKujiPrize, remainingTickets: number): IKujiPrizeTileItem {
  const isSoldOut = prize.remainingQuantity <= 0 || remainingTickets <= 0;

  return {
    ...toPrizeTile(prize),
    isSoldOut,
    note: isSoldOut ? null : 'Goes to whoever buys the final ticket, on top of that ticket\'s own prize.',
    stockClassName: getPrizeStockClasses(isSoldOut ? 0 : remainingTickets),
    stockLabel: isSoldOut ? 'Sold out' : `${remainingTickets} ticket${remainingTickets === 1 ? '' : 's'} left`,
  };
}

export function KujiPrizesView(props: IKujiPrizesViewProps) {
  if (!props.prizes || props.prizes.length === 0) {
    return null;
  }

  const lastOnePrize = props.prizes.find((prize) => isLastOnePrizeTier(prize.prizeTier));
  // One grid in tier order: single-prize tiers no longer leave most of a row empty.
  const prizeTiles = groupKujiPrizesByTier(props.prizes.filter((prize) => prize !== lastOnePrize))
    .flatMap((group) => group.items.map(toPrizeTile));

  return (
    <div className="mt-8 rounded-2xl border border-border/50 bg-card p-6 shadow-sm sm:p-8">
      <div className="mb-6 flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Tickets className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Prizes List</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Each ticket wins one prize.
          </p>
        </div>
      </div>

      <KujiPrizeTiles
        items={prizeTiles}
        featuredItem={lastOnePrize
          ? toLastOneTile(lastOnePrize, getKujiTicketSummary(props.prizes).remainingTickets)
          : null}
      />
    </div>
  );
}
