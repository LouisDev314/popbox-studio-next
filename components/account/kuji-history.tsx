'use client';

import { useState } from 'react';
import Link from 'next/link';
import { type InfiniteData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { AccountEmptyState } from '@/components/account/account-empty-state';
import { AccountProductIdentity } from '@/components/account/account-product-identity';
import { AccountPrizeTile } from '@/components/kuji/account-prize-tile';
import { AccountRevealOverlay } from '@/components/kuji/account-reveal-overlay';
import { RevealAllButton } from '@/components/kuji/reveal-all-button';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import MutationConfigs from '@/configs/api/mutation-config';
import QueryConfigs from '@/configs/api/query-config';
import { useAccountReveal } from '@/hooks/use-account-reveal';
import type { IAccountKujiResult, IKujiHistoryItem, IKujiHistoryPage } from '@/interfaces/account';
import { normalizeAccountKujiResult, normalizeAccountKujiResultCollection } from '@/lib/account-order-normalizers';
import { LocalDate } from '@/components/storefront/local-date';

interface IKujiGroup { key: string; orderPublicId: string; placedAt: string | null; product: IKujiHistoryItem['product']; results: IKujiHistoryItem[] }

function groupHistory(items: IKujiHistoryItem[]) {
  const groups = new Map<string, IKujiGroup>();
  items.forEach((result) => {
    const key = `${result.order.publicId}:${result.product.productId}`;
    const group = groups.get(key) ?? { key, orderPublicId: result.order.publicId, placedAt: result.order.placedAt, product: result.product, results: [] };
    group.results.push(result);
    groups.set(key, group);
  });
  return [...groups.values()];
}

function isWaiting(item: IKujiHistoryItem) {
  return !item.revealedAt && !item.voidedAt;
}

export function KujiHistory({ initialPage }: { initialPage: IKujiHistoryPage }) {
  const queryClient = useQueryClient();
  const reveal = useAccountReveal();
  // The ticket, or the whole kuji group, whose last reveal failed.
  const [failedId, setFailedId] = useState<string | null>(null);
  const query = useInfiniteQuery({
    queryKey: ['account', 'kuji'],
    queryFn: async ({ pageParam }: { pageParam: string | undefined }) => (await QueryConfigs.fetchAccountKujiHistory(pageParam)).data.data,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    initialData: { pages: [initialPage], pageParams: [undefined] },
    retry: false,
  });
  const items = query.data.pages.flatMap((page) => page.items);
  const groups = groupHistory(items);

  // In the order they appear on the page, so Reveal Next opens the next ticket down.
  const nextItem = groups.flatMap((group) => group.results).find(isWaiting);

  const applyRevealed = (revealed: IAccountKujiResult[]) => {
    const revealedById = new Map(revealed.map((result) => [result.id, result]));
    queryClient.setQueryData<InfiniteData<IKujiHistoryPage>>(['account', 'kuji'], (current) => current && {
      ...current,
      pages: current.pages.map((page) => ({
        ...page,
        items: page.items.map((entry) => ({ ...entry, ...revealedById.get(entry.id) })),
      })),
    });
    // Refetch in the background so the Orders badge is right when the customer opens that page.
    void queryClient.invalidateQueries({ queryKey: ['account', 'orders'], refetchType: 'all' });
  };

  const revealItem = async (item: IKujiHistoryItem) => {
    setFailedId(null);

    try {
      await reveal.play('single', [item.id], async () => {
        const response = await MutationConfigs.revealAccountTicket({ publicId: item.order.publicId, ticketId: item.id });
        const revealed = normalizeAccountKujiResult(response.data.data);
        if (!revealed?.prize || revealed.id !== item.id) throw new Error('Invalid reveal response');
        applyRevealed([revealed]);
        return [{ id: revealed.id, kujiProduct: { name: item.product.name }, prize: revealed.prize }];
      });
    } catch {
      setFailedId(item.id);
    }
  };

  const revealGroup = async (group: IKujiGroup) => {
    const alreadyOpen = new Set(group.results.filter((item) => !isWaiting(item)).map((item) => item.id));
    setFailedId(null);

    try {
      await reveal.play('all', group.results.filter(isWaiting).map((item) => item.id), async () => {
        const response = await MutationConfigs.revealAllAccountTickets({
          publicId: group.orderPublicId,
          productId: group.product.productId,
        });
        const { results } = normalizeAccountKujiResultCollection(response.data.data);
        // Can include tickets of this kuji that are still behind Load More.
        const opened = results.filter((result) => result.prize && !alreadyOpen.has(result.id));
        if (opened.length === 0) throw new Error('Invalid reveal response');
        applyRevealed(results);
        return opened.map((result) => ({ id: result.id, kujiProduct: { name: group.product.name }, prize: result.prize }));
      });
    } catch {
      setFailedId(group.key);
    }
  };

  if (groups.length === 0) {
    return <AccountEmptyState icon={Gift} title="No Kuji history yet" description="Your Kuji prizes will appear here after an eligible purchase." actionHref="/products?type=kuji" actionLabel="Browse Kuji" />;
  }

  return (
    <div className="space-y-8">
      <AccountRevealOverlay
        reveal={reveal}
        hasTicketsToReveal={Boolean(nextItem)}
        onRevealNext={nextItem ? () => void revealItem(nextItem) : undefined}
      />
      {groups.map((group) => {
        const hasRevealedPrize = group.results.some((result) => result.revealedAt);

        return (
          <section key={group.key} className="border-b border-border pb-8">
            <div className="min-w-0">
              <AccountProductIdentity
                size="compact"
                name={group.product.name}
                productSlug={group.product.slug}
                isStorefrontAccessible={group.product.isStorefrontAccessible}
                imageUrl={group.product.imageUrl}
                imageAltText={group.product.imageAltText}
              />
              <p className="mt-2 text-sm text-muted-foreground">
                <Link href={`/account/orders/${encodeURIComponent(group.orderPublicId)}`} className="underline-offset-4 hover:text-foreground hover:underline">Order {group.orderPublicId}</Link>
                {group.placedAt ? <> · <LocalDate value={group.placedAt} /></> : null}
                {` · ${group.results.length} ${group.results.length === 1 ? 'prize' : 'prizes'}`}
              </p>
            </div>
            {group.results.filter(isWaiting).length > 1 ? (
              <RevealAllButton
                productName={group.product.name}
                disabled={reveal.run !== null}
                onClick={() => void revealGroup(group)}
              />
            ) : null}
            {failedId === group.key ? (
              <p role="alert" className="mt-3 text-sm text-destructive">These prizes could not be revealed. Please try again.</p>
            ) : null}
            <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
              {group.results.map((result) => (
                <div key={result.id} className="flex flex-col">
                  <div className="grow">
                    <AccountPrizeTile
                      result={result}
                      productName={group.product.name}
                      isRevealing={Boolean(reveal.run?.ticketIds.includes(result.id))}
                      onReveal={() => void revealItem(result)}
                    />
                  </div>
                  {failedId === result.id ? (
                    <p role="alert" className="mt-2 text-xs text-destructive">This prize could not be revealed. Please try again.</p>
                  ) : result.revealedAt ? (
                    <p className="mt-2 text-xs text-muted-foreground">Revealed <LocalDate value={result.revealedAt} /></p>
                  ) : hasRevealedPrize ? (
                    // Keeps a ticket the same height as the dated prize next to it.
                    <p aria-hidden="true" className="mt-2 text-xs">&nbsp;</p>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {query.isFetchingNextPage ? (
        <div className="space-y-3" role="status" aria-label="Loading more prizes">
          {Array.from({ length: 2 }).map((_, index) => (
            <Skeleton key={index} className="h-32 w-full rounded-2xl" />
          ))}
        </div>
      ) : null}
      {query.hasNextPage ? <div className="flex flex-col items-center gap-3"><Button variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>Load More</Button>{query.isFetchNextPageError ? <p className="text-sm text-destructive">More prizes could not be loaded. Try again.</p> : null}</div> : null}
    </div>
  );
}
