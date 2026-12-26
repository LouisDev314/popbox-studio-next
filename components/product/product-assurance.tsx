import { BadgeCheck, type LucideIcon, Package, Truck } from 'lucide-react';
import type { IShippingSettings } from '@/interfaces/shipping';
import { SHIPPED_WITHIN_TEXT } from '@/lib/seo';
import { formatShippingAmount } from '@/utils/shipping';

interface IProductAssuranceProps {
  shippingSettings: IShippingSettings | null;
}

function AssuranceRow(props: { icon: LucideIcon; text: string }) {
  const Icon = props.icon;

  return (
    <li className="flex gap-3">
      <Icon aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary-strong" />
      <span>{props.text}</span>
    </li>
  );
}

function getFreeShippingText(settings: IShippingSettings): string {
  const price = (cents: number) => formatShippingAmount(cents, settings.currency);

  return `Free shipping from ${price(settings.calgaryFreeShippingThresholdCents)} in Calgary, `
    + `${price(settings.albertaFreeShippingThresholdCents)} in Alberta and `
    + `${price(settings.freeShippingThresholdCents)} across Canada`;
}

/** Shown under Add to Cart: that it's authentic, when it ships, and when shipping is free. */
export function ProductAssurance({ shippingSettings }: IProductAssuranceProps) {
  return (
    <ul
      aria-label="Shipping and authenticity"
      className="mt-5 space-y-2.5 border-t border-border/60 pt-4 text-sm font-medium leading-6 text-pretty text-foreground"
      data-testid="product-assurance"
    >
      <AssuranceRow icon={BadgeCheck} text="Authentic merchandise" />
      <AssuranceRow icon={Truck} text={`Will be ${SHIPPED_WITHIN_TEXT}`} />
      {shippingSettings ? <AssuranceRow icon={Package} text={getFreeShippingText(shippingSettings)} /> : null}
    </ul>
  );
}
