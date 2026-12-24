'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { AccountProductIdentity } from '@/components/account/account-product-identity';
import { OrderStatusBadge } from '@/components/account/order-status-badge';
import { AccountPrizeResults } from '@/components/kuji/account-prize-results';
import { AccountRevealOverlay } from '@/components/kuji/account-reveal-overlay';
import MutationConfigs from '@/configs/api/mutation-config';
import { useAccountReveal } from '@/hooks/use-account-reveal';
import type { IAccountKujiResult, ICustomerOrderDetail } from '@/interfaces/account';
import type { IShipment } from '@/interfaces/order';
import {
  isAccountKujiResult,
  normalizeAccountKujiResult,
  normalizeAccountKujiResultCollection,
  normalizeAccountOrderDetail,
} from '@/lib/account-order-normalizers';
import { formatPrice } from '@/lib/utils';
import { LocalDate } from '@/components/storefront/local-date';
import { getTrackingUrl } from '@/utils/shipping';
import { TrackPackageButton } from '@/components/storefront/track-package-button';
import { formatCanadianPhone } from '@/utils/phone';

type TOrderItem = ICustomerOrderDetail['items'][number];

function readAddressValue(address: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const value = address[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function ShipmentSection({ shipment }: { shipment: IShipment }) {
  const trackingUrl = getTrackingUrl(shipment);
  const carrierLabel = shipment.carrierName ?? (shipment.deliveredAt ? 'Hand delivered by PopBox Studio' : 'Carrier pending');

  return (
    <div>
      <h2 className="text-sm font-semibold">Shipment</h2>
      <div className="mt-2 text-sm leading-6 text-muted-foreground">
        {shipment.deliveredAt ? <p className="font-medium text-foreground">Delivered <LocalDate value={shipment.deliveredAt} withTime /></p> : null}
        <p>{carrierLabel}</p>
        {shipment.trackingNumber ? <p>Tracking {shipment.trackingNumber}</p> : null}
        <TrackPackageButton className="mt-3" trackingNumber={shipment.trackingNumber} trackingUrl={trackingUrl} />
      </div>
    </div>
  );
}

export function OrderDetail({ order: rawOrder }: { order: ICustomerOrderDetail }) {
  const order = useMemo(() => normalizeAccountOrderDetail(rawOrder), [rawOrder]);
  const queryClient = useQueryClient();
  const reveal = useAccountReveal();
  const [syncedItems, setSyncedItems] = useState(order.items);
  const [results, setResults] = useState<IAccountKujiResult[]>(() => (
    order.items.flatMap((item) => item.kujiResults.filter(isAccountKujiResult))
  ));
  const [revealError, setRevealError] = useState<{ productId: string; message: string } | null>(null);

  // A refreshed order replaces the local results.
  if (syncedItems !== order.items) {
    setSyncedItems(order.items);
    setResults(order.items.flatMap((item) => item.kujiResults.filter(isAccountKujiResult)));
  }

  const address = order.shippingAddress;
  const fullName = readAddressValue(address, 'fullName', 'name') || [order.customer.firstName, order.customer.lastName].filter(Boolean).join(' ');
  const city = readAddressValue(address, 'city');
  const province = readAddressValue(address, 'province', 'state');
  const postalCode = readAddressValue(address, 'postalCode', 'postal_code');
  const resultById = new Map(results.map((result) => [result.id, result]));
  // In the order they appear on the page, so Reveal Next opens the next ticket down.
  const nextTicket = order.items
    .flatMap((item) => item.kujiResults.filter(isAccountKujiResult).map((result) => ({ item, result: resultById.get(result.id) ?? result })))
    .find(({ result }) => !result.revealedAt && !result.voidedAt);

  const refreshAccountLists = () => {
    // Refetch in the background so the Orders badge and Kuji History are right when the customer goes back.
    void queryClient.invalidateQueries({ queryKey: ['account', 'orders'], refetchType: 'all' });
    void queryClient.invalidateQueries({ queryKey: ['account', 'kuji'], refetchType: 'all' });
  };

  const applyRevealed = (revealed: IAccountKujiResult[]) => {
    const revealedById = new Map(revealed.map((result) => [result.id, result]));
    setResults((current) => current.map((result) => revealedById.get(result.id) ?? result));
    refreshAccountLists();
  };

  const revealOne = async (item: TOrderItem, resultId: string) => {
    setRevealError(null);

    try {
      await reveal.play('single', [resultId], async () => {
        const response = await MutationConfigs.revealAccountTicket({ publicId: order.publicId, ticketId: resultId });
        const revealed = normalizeAccountKujiResult(response.data.data);
        if (!revealed?.prize || revealed.id !== resultId) throw new Error('Invalid reveal response');
        applyRevealed([revealed]);
        return [{ id: revealed.id, kujiProduct: { name: item.productName }, prize: revealed.prize }];
      });
    } catch {
      setRevealError({ productId: item.productId, message: 'This prize could not be revealed. Please try again.' });
    }
  };

  const revealAll = async (item: TOrderItem, waitingIds: string[]) => {
    setRevealError(null);

    try {
      await reveal.play('all', waitingIds, async () => {
        const response = await MutationConfigs.revealAllAccountTickets({ publicId: order.publicId, productId: item.productId });
        const revealed = normalizeAccountKujiResultCollection(response.data.data).results;
        const opened = revealed.filter((result) => result.prize && waitingIds.includes(result.id));
        if (opened.length === 0) throw new Error('Invalid reveal response');
        applyRevealed(revealed);
        return opened.map((result) => ({ id: result.id, kujiProduct: { name: item.productName }, prize: result.prize }));
      });
    } catch {
      setRevealError({ productId: item.productId, message: 'These prizes could not be revealed. Please try again.' });
    }
  };

  const rawPhone = order.customer.phone ?? readAddressValue(address, 'phone');
  const phone = formatCanadianPhone(rawPhone) ?? rawPhone;
  const line2 = readAddressValue(address, 'line2');
  const timeline = [
    { label: 'Paid', value: order.paidAt },
    { label: 'Cancelled', value: order.cancelledAt },
    { label: 'Refunded', value: order.refundedAt },
  ].filter((entry): entry is { label: string; value: string } => Boolean(entry.value));

  return (
    <div>
      <AccountRevealOverlay
        reveal={reveal}
        hasTicketsToReveal={Boolean(nextTicket)}
        onRevealNext={nextTicket ? () => void revealOne(nextTicket.item, nextTicket.result.id) : undefined}
      />
      <Link href="/account/orders" className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"><ArrowLeft className="h-4 w-4" />Back to Orders</Link>
      <header className="mt-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="min-w-0 break-all text-2xl font-semibold tracking-tight sm:text-3xl">{order.publicId}</h1>
          <OrderStatusBadge status={order.status} />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">Placed <LocalDate value={order.placedAt ?? order.createdAt} withTime /></p>
      </header>

      <div className="mt-10 grid gap-10 xl:grid-cols-[minmax(0,1fr)_20rem] xl:gap-12">
        <div className="space-y-12">
          <section id="kuji-prizes" className="scroll-mt-28">
            <h2 className="text-lg font-semibold">Items</h2>
            <ul className="mt-5 space-y-8">
              {order.items.map((item) => (
                <li key={`${item.productId}:${item.variantId ?? 'product'}`}>
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex min-w-0">
                      <AccountProductIdentity
                        name={item.productName}
                        productSlug={item.productSlug}
                        isStorefrontAccessible={item.isStorefrontAccessible}
                        imageUrl={item.imageUrl}
                        imageAltText={item.imageAltText}
                        variantName={item.variantName}
                        variantSku={item.variantSku}
                      />
                    </div>
                    <p className="shrink-0 font-medium tabular-nums">{formatPrice(item.lineTotalCents, order.currency)}</p>
                  </div>
                  <p className="mt-1 pl-[5.25rem] text-sm text-muted-foreground tabular-nums">
                    Qty {item.quantity} · {formatPrice(item.unitPriceCents, order.currency)} each
                  </p>
                  {item.productType === 'kuji' ? (
                    <AccountPrizeResults
                      results={item.kujiResults
                        .filter(isAccountKujiResult)
                        .map((result) => resultById.get(result.id) ?? result)}
                      productName={item.productName}
                      isRevealing={(resultId) => Boolean(reveal.run?.ticketIds.includes(resultId))}
                      onReveal={(resultId) => void revealOne(item, resultId)}
                      onRevealAll={(resultIds) => void revealAll(item, resultIds)}
                      isBusy={reveal.run !== null}
                      error={revealError?.productId === item.productId ? revealError.message : null}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Delivery details" className="grid gap-8 sm:grid-cols-2">
            <div>
              <h2 className="text-sm font-semibold">Contact</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{order.customer.email}{phone ? <><br />{phone}</> : null}</p>
            </div>
            <div>
              <h2 className="text-sm font-semibold">Shipping Address</h2>
              <address className="mt-2 text-sm not-italic leading-6 text-muted-foreground">{fullName ? <>{fullName}<br /></> : null}{readAddressValue(address, 'line1')}<br />{line2 ? <>{line2}<br /></> : null}{[city, province, postalCode].filter(Boolean).join(', ')}<br />{readAddressValue(address, 'countryCode', 'country_code')}</address>
            </div>
            {order.shipment ? <ShipmentSection shipment={order.shipment} /> : null}
          </section>
        </div>

        <aside className="h-fit rounded-2xl bg-muted/50 p-6">
          <h2 className="text-lg font-semibold">Summary</h2>
          <dl className="mt-5 space-y-3 text-sm tabular-nums">
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Subtotal</dt><dd>{formatPrice(order.subtotalCents, order.currency)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Shipping</dt><dd>{formatPrice(order.shippingCents, order.currency)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Tax</dt><dd>{formatPrice(order.taxCents, order.currency)}</dd></div>
            {order.discountCents > 0 ? <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Discount</dt><dd>-{formatPrice(order.discountCents, order.currency)}</dd></div> : null}
            <div className="flex justify-between gap-4 pt-3 text-base font-semibold"><dt>Total</dt><dd>{formatPrice(order.totalCents, order.currency)}</dd></div>
          </dl>
          {timeline.length > 0 ? (
            <dl className="mt-6 space-y-1.5 text-xs text-muted-foreground">
              {timeline.map((entry) => (
                <div key={entry.label} className="flex justify-between gap-4"><dt>{entry.label}</dt><dd className="text-right"><LocalDate value={entry.value} withTime /></dd></div>
              ))}
            </dl>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
