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

export function KujiPrizesView(props: IKujiPrizesViewProps) {
  if (!props.prizes || props.prizes.length === 0) {
    return null;
  }

  // One grid in tier order: single-prize tiers no longer leave most of a row empty.
  const prizeTiles = groupKujiPrizesByTier(props.prizes).flatMap((group) => group.items.map(toPrizeTile));
  const hasLastOnePrize = props.prizes.some((prize) => isLastOnePrizeTier(prize.prizeTier));

  return (
    <div className="mt-8 rounded-2xl border border-border/50 bg-card p-6 shadow-sm sm:p-8">
      <div className="mb-6 flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Tickets className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Prizes List</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Each ticket draws one prize at random from what&apos;s left.
            {hasLastOnePrize ? ' The Last One Prize goes to whoever buys the final ticket.' : ''}
          </p>
        </div>
      </div>

      <KujiPrizeTiles items={prizeTiles} />
    </div>
  );
}
