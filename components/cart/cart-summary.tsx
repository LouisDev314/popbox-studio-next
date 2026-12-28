'use client';

import { type ReactNode } from 'react';
import Link from 'next/link';
import { FreeShippingStatus } from '@/components/cart/free-shipping-status';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { usePublicShippingSettings } from '@/hooks/use-public-shipping-settings';
import { type ICartSummary } from '@/interfaces/cart';
import { type CheckoutQuoteData } from '@/interfaces/checkout';
import { cn, formatPrice } from '@/lib/utils';
// TEMP: Tax disabled (not collecting tax yet)
// import { Tooltip } from '@/components/ui/tooltip-card';
// import { CircleQuestionMark } from 'lucide-react';

interface ICartSummaryProps {
  actionHref?: string;
  actionLabel?: string;
  className?: string;
  heading?: string | null;
  /** The address is filled in, but its price check failed. */
  isQuoteFailed?: boolean;
  isQuotePending?: boolean;
  note?: ReactNode;
  quote?: CheckoutQuoteData | null;
  summary: ICartSummary;
}

function formatTaxRate(ratePpm: number): string {
  const rate = ratePpm / 10000;

  return `${Number.isInteger(rate) ? rate.toFixed(0) : rate.toFixed(2)}%`;
}

function getTaxRows(quote: CheckoutQuoteData | null) {
  const taxBreakdown = quote?.taxBreakdown;

  if (!taxBreakdown) {
    return [];
  }

  return [
    { amountCents: taxBreakdown.gstCents, label: 'GST', ratePpm: taxBreakdown.gstRatePpm },
    { amountCents: taxBreakdown.pstCents, label: 'PST', ratePpm: taxBreakdown.pstRatePpm },
    { amountCents: taxBreakdown.hstCents, label: 'HST', ratePpm: taxBreakdown.hstRatePpm },
    { amountCents: taxBreakdown.qstCents, label: 'QST', ratePpm: taxBreakdown.qstRatePpm },
  ].filter((row) => row.amountCents > 0 || row.ratePpm > 0);
}

function getTaxComponentLabel(row: {
  label: string;
  ratePpm: number;
}): string {
  if (row.ratePpm <= 0) {
    return row.label;
  }

  return `${row.label} ${formatTaxRate(row.ratePpm)}`;
}

function getPrimaryTaxLabel(taxRows: ReturnType<typeof getTaxRows>): string {
  if (taxRows.length !== 1) {
    return 'Tax';
  }

  const [taxRow] = taxRows;

  if (!taxRow?.label) {
    return 'Tax';
  }

  return `Tax (${getTaxComponentLabel(taxRow)})`;
}

function CartSummaryHeader(props: {
  heading: string | null;
  note?: ReactNode;
}) {
  if (props.heading === null && !props.note) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        {props.heading !== null ? (
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">{props.heading}</h2>
        ) : null}
      </div>
      {props.note ? (
        <p className="text-sm text-muted-foreground">{props.note}</p>
      ) : null}
    </div>
  );
}

function BackendQuoteTotals(props: {
  currency: string;
  quote: CheckoutQuoteData | null;
}) {
  if (!props.quote) {
    return null;
  }

  const taxRows = getTaxRows(props.quote);
  const primaryTaxLabel = getPrimaryTaxLabel(taxRows);
  const shouldShowBreakdownRows = taxRows.length > 1;

  return (
    <div className="space-y-2" data-testid="cart-summary-backend-totals">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
        <span className="text-muted-foreground">{primaryTaxLabel}</span>
        <span className="font-medium text-foreground">
          {formatPrice(props.quote.taxCents, props.currency)}
        </span>
      </div>
      {shouldShowBreakdownRows ? (
        <div className="space-y-1.5 px-3 py-1">
          {taxRows.map((row) => (
            <div key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
              <span className="text-muted-foreground">{getTaxComponentLabel(row)}</span>
              <span className="font-medium text-foreground">
                {formatPrice(row.amountCents, props.currency)}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function getShippingLabel(params: {
  currency: string;
  isQuoteFailed: boolean;
  quote: CheckoutQuoteData | null;
}): string {
  if (params.quote) {
    if (params.quote.shippingCents === 0) {
      return 'Free';
    }

    return formatPrice(params.quote.shippingCents, params.currency);
  }

  return params.isQuoteFailed ? 'Not calculated yet' : 'Enter address';
}

export function CartSummary(props: ICartSummaryProps) {
  const shippingSettings = usePublicShippingSettings();
  const resolvedHeading = props.heading === undefined ? 'Order summary' : props.heading;
  const resolvedNote = props.note;
  const hasHeaderContent = resolvedHeading !== null || Boolean(resolvedNote);
  const quote = props.quote ?? null;
  const isQuoteLoading = Boolean(props.isQuotePending) && !quote;
  const shippingLabel = getShippingLabel({
    currency: props.summary.currency,
    isQuoteFailed: Boolean(props.isQuoteFailed),
    quote,
  });
  const subtotalCents = quote?.subtotalCents ?? props.summary.subtotalCents;

  return (
    <div className={cn('rounded-4xl border border-border/60 bg-card p-6 shadow-sm', props.className)} data-testid="cart-summary">
      <CartSummaryHeader
        heading={resolvedHeading}
        note={resolvedNote}
      />

      <div
        className={cn('space-y-3', hasHeaderContent ? 'mt-4' : '')}
        aria-busy={isQuoteLoading}
      >
        <div className="flex items-center justify-between rounded-2xl bg-muted/35 px-4 py-3 text-sm">
          <span className="text-muted-foreground">Items</span>
          <span className="font-medium text-foreground">{props.summary.totalItems}</span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
          <span className="text-muted-foreground">Subtotal</span>
          <span className="font-medium text-foreground">
            {formatPrice(subtotalCents, props.summary.currency)}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
          <span className="text-muted-foreground">Shipping</span>
          {isQuoteLoading ? (
            <Skeleton aria-label="Calculating shipping" role="status" className="h-4 w-16 rounded-full" />
          ) : (
            <span className={cn('font-medium', quote ? 'text-foreground' : 'text-muted-foreground')}>{shippingLabel}</span>
          )}
        </div>

        {quote ? (
          <FreeShippingStatus
            mode="contextual"
            isFree={quote.shippingCents === 0}
            region={quote.shippingRegion}
            thresholdCents={quote.appliedFreeShippingThresholdCents}
            subtotalCents={quote.subtotalCents}
            settings={shippingSettings.settings}
            className="rounded-2xl bg-accent/45 px-4 py-3 text-sm"
          />
        ) : isQuoteLoading ? (
          <Skeleton className="h-11 rounded-2xl" />
        ) : props.isQuoteFailed ? null : (
          <FreeShippingStatus
            mode="generic"
            settings={shippingSettings.settings}
            subtotalCents={props.summary.subtotalCents}
            className="rounded-2xl bg-accent/45 px-4 py-3 text-sm"
          />
        )}

        <BackendQuoteTotals currency={props.summary.currency} quote={quote} />

        {quote ? (
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-border/60 pt-4">
            <span className="text-base font-semibold text-foreground">Total</span>
            <span className="text-xl font-bold text-foreground">
              {formatPrice(quote.totalCents, props.summary.currency)}
            </span>
          </div>
        ) : isQuoteLoading ? (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border/60 pt-4">
            <span className="text-base font-semibold text-foreground">Total</span>
            <Skeleton aria-label="Calculating total" role="status" className="h-6 w-24 rounded-full" />
          </div>
        ) : null}
      </div>

      {props.actionHref && props.actionLabel ? (
        <Button asChild size="lg" className="mt-6 h-12 w-full rounded-full text-base font-semibold">
          <Link href={props.actionHref}>{props.actionLabel}</Link>
        </Button>
      ) : null}
    </div>
  );
}
