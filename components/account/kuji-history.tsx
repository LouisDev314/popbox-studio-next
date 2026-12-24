'use client';

import { useState } from 'react';
import Link from 'next/link';
import { type InfiniteData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { AccountEmptyState } from '@/components/account/account-empty-state';
import { AccountProductIdentity } from '@/components/account/account-product-identity';
import { AccountPrizeTile } from '@/components/kuji/account-prize-tile';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import MutationConfigs from '@/configs/api/mutation-config';
import QueryConfigs from '@/configs/api/query-config';
import { useFocusRevealedPrize } from '@/hooks/use-focus-revealed-prize';
import type { IKujiHistoryItem, IKujiHistoryPage } from '@/interfaces/account';
import { normalizeAccountKujiResult } from '@/lib/account-order-normalizers';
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

export function KujiHistory({ initialPage }: { initialPage: IKujiHistoryPage }) {
  const queryClient = useQueryClient();
  const focusRevealedPrize = useFocusRevealedPrize();
  const [revealingId, setRevealingId] = useState<string | null>(null);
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

  const reveal = async (item: IKujiHistoryItem) => {
    if (revealingId !== null) return;
    setFailedId(null);
    setRevealingId(item.id);

    try {
      const response = await MutationConfigs.revealAccountTicket({ publicId: item.order.publicId, ticketId: item.id });
      const revealed = normalizeAccountKujiResult(response.data.data);
      if (!revealed?.prize || revealed.id !== item.id) throw new Error('Invalid reveal response');
      focusRevealedPrize(revealed.id);
      queryClient.setQueryData<InfiniteData<IKujiHistoryPage>>(['account', 'kuji'], (current) => current && {
        ...current,
        pages: current.pages.map((page) => ({
          ...page,
          items: page.items.map((entry) => entry.id === revealed.id ? { ...entry, ...revealed } : entry),
        })),
      });
      // Refetch in the background so the Orders badge is right when the customer opens that page.
      void queryClient.invalidateQueries({ queryKey: ['account', 'orders'], refetchType: 'all' });
    } catch {
      setFailedId(item.id);
    } finally {
      setRevealingId(null);
    }
  };

  if (groups.length === 0) {
    return <AccountEmptyState icon={Gift} title="No Kuji history yet" description="Your Kuji prizes will appear here after an eligible purchase." actionHref="/products?type=kuji" actionLabel="Browse Kuji" />;
  }

  return (
    <div className="space-y-8">
      {groups.map((group) => (
        <section key={group.key} className="border-b border-border pb-8">
          <div className="flex gap-4">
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
          </div>
          <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
            {group.results.map((result) => (
              <div key={result.id} className="flex flex-col">
                <div className="grow">
                  <AccountPrizeTile
                    result={result}
                    productName={group.product.name}
                    isRevealing={revealingId === result.id}
                    onReveal={() => void reveal(result)}
                  />
                </div>
                {failedId === result.id ? (
                  <p role="alert" className="mt-2 text-xs text-destructive">This prize could not be revealed. Please try again.</p>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {result.revealedAt ? <>Revealed <LocalDate value={result.revealedAt} /></> : result.voidedAt ? null : 'Not revealed yet'}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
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
