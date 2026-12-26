import type { ReactNode } from 'react';
import { BadgeCheck, type LucideIcon, Package, Truck } from 'lucide-react';
import type { IShippingSettings } from '@/interfaces/shipping';
import { PROCESSING_DAYS, TRANSIT_DAYS } from '@/lib/seo';
import { formatPrice } from '@/lib/utils';

interface IProductAssuranceProps {
  shippingSettings: IShippingSettings | null;
}

function AssuranceRow(props: { children?: ReactNode; icon: LucideIcon; lead: string }) {
  const Icon = props.icon;

  return (
    <li className="flex gap-3">
      <Icon aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary-strong" />
      <span>
        <span className="font-medium text-foreground">{props.lead}</span>
        {props.children ? <> {props.children}</> : null}
      </span>
    </li>
  );
}

/** Shown under Add to Cart: when it arrives, what shipping costs, and that it's authentic. */
export function ProductAssurance({ shippingSettings }: IProductAssuranceProps) {
  return (
    <ul
      aria-label="Delivery and authenticity"
      className="mt-5 space-y-2.5 border-t border-border/60 pt-4 text-sm leading-6 text-pretty text-muted-foreground"
      data-testid="product-assurance"
    >
      <AssuranceRow
        icon={Truck}
        lead={`Ships from Calgary in ${PROCESSING_DAYS.min}–${PROCESSING_DAYS.max} business days.`}
      >
        Most orders arrive {TRANSIT_DAYS.min}–{TRANSIT_DAYS.max} business days after that.
      </AssuranceRow>
      {shippingSettings ? (
        <AssuranceRow
          icon={Package}
          lead={`Shipping is ${formatPrice(shippingSettings.flatShippingCents, shippingSettings.currency)},`}
        >
          or free from {formatPrice(shippingSettings.freeShippingThresholdCents, shippingSettings.currency)}{' '}
          ({formatPrice(shippingSettings.albertaFreeShippingThresholdCents, shippingSettings.currency)} in Alberta,{' '}
          {formatPrice(shippingSettings.calgaryFreeShippingThresholdCents, shippingSettings.currency)} in Calgary).
        </AssuranceRow>
      ) : null}
      <AssuranceRow icon={BadgeCheck} lead="Authentic merchandise." />
    </ul>
  );
}
