'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Gift } from 'lucide-react';
import { AccountProductIdentity } from '@/components/account/account-product-identity';
import { OrderStatusBadge } from '@/components/account/order-status-badge';
import { AccountPrizeResults } from '@/components/kuji/account-prize-results';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import MutationConfigs from '@/configs/api/mutation-config';
import { useFocusRevealedPrize } from '@/hooks/use-focus-revealed-prize';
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
  const focusRevealedPrize = useFocusRevealedPrize();
  const [results, setResults] = useState<IAccountKujiResult[]>(() => (
    order.items.flatMap((item) => item.kujiResults.filter(isAccountKujiResult))
  ));
  const [pendingResultId, setPendingResultId] = useState<string | null>(null);
  const [isRevealingAll, setIsRevealingAll] = useState(false);
  const [revealError, setRevealError] = useState('');
  const address = order.shippingAddress;
  const fullName = readAddressValue(address, 'fullName', 'name') || [order.customer.firstName, order.customer.lastName].filter(Boolean).join(' ');
  const city = readAddressValue(address, 'city');
  const province = readAddressValue(address, 'province', 'state');
  const postalCode = readAddressValue(address, 'postalCode', 'postal_code');
  const resultById = new Map(results.map((result) => [result.id, result]));
  const unrevealedCount = results.filter((result) => !result.revealedAt && !result.voidedAt).length;

  useEffect(() => {
    setResults(order.items.flatMap((item) => item.kujiResults.filter(isAccountKujiResult)));
  }, [order.items]);

  const refreshAccountLists = () => {
    // Refetch in the background so the Orders badge and Kuji History are right when the customer goes back.
    void queryClient.invalidateQueries({ queryKey: ['account', 'orders'], refetchType: 'all' });
    void queryClient.invalidateQueries({ queryKey: ['account', 'kuji'], refetchType: 'all' });
  };

  const revealOne = async (resultId: string) => {
    if (pendingResultId !== null || isRevealingAll) return;
    setRevealError('');
    setPendingResultId(resultId);

    try {
      const response = await MutationConfigs.revealAccountTicket({ publicId: order.publicId, ticketId: resultId });
      const revealed = normalizeAccountKujiResult(response.data.data);
      if (!revealed || revealed.id !== resultId) throw new Error('Invalid reveal response');
      focusRevealedPrize(resultId);
      setResults((current) => current.map((result) => result.id === revealed.id ? revealed : result));
      refreshAccountLists();
    } catch {
      setRevealError('This prize could not be revealed. Please try again.');
    } finally {
      setPendingResultId(null);
    }
  };

  const revealAll = async () => {
    const firstUnrevealedId = results.find((result) => !result.revealedAt && !result.voidedAt)?.id ?? null;
    setRevealError('');
    setIsRevealingAll(true);

    try {
      const response = await MutationConfigs.revealAllAccountTickets(order.publicId);
      focusRevealedPrize(firstUnrevealedId);
      setResults(normalizeAccountKujiResultCollection(response.data.data).results);
      refreshAccountLists();
    } catch {
      setRevealError('Your prizes could not be revealed. Please try again.');
    } finally {
      setIsRevealingAll(false);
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
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold">Items</h2>
              {unrevealedCount > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isRevealingAll || pendingResultId !== null}
                  onClick={() => void revealAll()}
                >
                  {isRevealingAll ? <Spinner className="mr-2" /> : <Gift className="mr-2 h-4 w-4" />}
                  Reveal all prizes
                </Button>
              ) : null}
            </div>
            <ul className="mt-5 space-y-8">
              {order.items.map((item) => (
                <li key={`${item.productId}:${item.variantId ?? 'product'}`}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
                    <div className="min-w-0">
                      <AccountProductIdentity
                        name={item.productName}
                        productSlug={item.productSlug}
                        isStorefrontAccessible={item.isStorefrontAccessible}
                        imageUrl={item.imageUrl}
                        imageAltText={item.imageAltText}
                        variantName={item.variantName}
                        variantSku={item.variantSku}
                      />
                      <p className="mt-1 pl-[5.25rem] text-sm text-muted-foreground tabular-nums">
                        Qty {item.quantity} · {formatPrice(item.unitPriceCents, order.currency)} each
                      </p>
                    </div>
                    <p className="font-medium tabular-nums">{formatPrice(item.lineTotalCents, order.currency)}</p>
                  </div>
                  {item.productType === 'kuji' ? (
                    <AccountPrizeResults
                      results={item.kujiResults
                        .filter(isAccountKujiResult)
                        .map((result) => resultById.get(result.id) ?? result)}
                      productName={item.productName}
                      isRevealing={(resultId) => isRevealingAll || pendingResultId === resultId}
                      onReveal={(resultId) => void revealOne(resultId)}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
            {revealError ? <p role="alert" className="mt-3 text-sm text-destructive">{revealError}</p> : null}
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
