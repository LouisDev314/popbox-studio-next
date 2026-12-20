import type { IShippingSettings, ShippingRegion } from '@/interfaces/shipping';
import { cn } from '@/lib/utils';
import { calculateFreeShippingProgress } from '@/utils/shipping';

type FreeShippingStatusProps = {
  className?: string;
  settings: IShippingSettings | null;
  subtotalCents?: number;
} & (
  | {
    mode: 'generic';
  }
  | {
    /** The backend's quote decides free shipping; the client never infers it. */
    isFree: boolean;
    mode: 'contextual';
    region?: ShippingRegion;
    thresholdCents?: number;
  }
);

const REGION_PHRASES: Record<ShippingRegion, string> = {
  calgary: 'in Calgary',
  alberta: 'in Alberta',
  canada: 'across Canada',
};

/** Whole-dollar amounts drop the cents ("$110"); others keep them ("$27.01"). */
function formatShippingAmount(cents: number, currency = 'CAD') {
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/** Before an address is known: distance to the nationwide threshold. */
function getGenericMessage(settings: IShippingSettings, subtotalCents: number | undefined) {
  const progress = subtotalCents === undefined
    ? null
    : calculateFreeShippingProgress({
      eligibleSubtotalCents: subtotalCents,
      region: 'canada',
      thresholdCents: settings.freeShippingThresholdCents,
    });

  if (!progress) {
    return `Free shipping on orders over ${formatShippingAmount(settings.freeShippingThresholdCents, settings.currency)} across Canada.`;
  }

  // The nationwide threshold is the highest one, so clearing it means free shipping anywhere.
  return progress.qualified
    ? 'Free shipping across Canada.'
    : `You’re ${formatShippingAmount(progress.remainingCents, settings.currency)} away from free shipping across Canada.`;
}

export function FreeShippingStatus(props: FreeShippingStatusProps) {
  let headline: string | null = null;

  if (props.mode === 'contextual' && props.isFree) {
    headline = 'Free shipping unlocked.';
  } else if (props.mode === 'contextual' && props.region && props.subtotalCents !== undefined) {
    const progress = calculateFreeShippingProgress({
      eligibleSubtotalCents: props.subtotalCents,
      region: props.region,
      thresholdCents: props.thresholdCents,
    });
    if (progress && !progress.qualified) {
      headline = `You’re ${formatShippingAmount(progress.remainingCents, props.settings?.currency)} away from free shipping ${REGION_PHRASES[progress.region]}.`;
    }
  } else if (props.settings) {
    headline = getGenericMessage(props.settings, props.subtotalCents);
  }

  // No settings yet: the Shipping row already says it's calculated later, so don't repeat it.
  if (!headline) {
    return null;
  }

  return (
    <p className={cn('font-medium text-foreground', props.className)}>{headline}</p>
  );
}
