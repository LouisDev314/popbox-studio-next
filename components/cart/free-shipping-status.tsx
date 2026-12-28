import type { IShippingSettings, ShippingRegion } from '@/interfaces/shipping';
import { cn } from '@/lib/utils';
import { calculateFreeShippingProgress, formatShippingAmount } from '@/utils/shipping';

type FreeShippingStatusProps = {
  className?: string;
  settings: IShippingSettings | null;
} & (
  | {
    mode: 'generic';
    subtotalCents?: number;
  }
  | {
    /** The backend's quote decides free shipping; the client never infers it. */
    isFree: boolean;
    mode: 'contextual';
    region: ShippingRegion;
    subtotalCents: number;
    thresholdCents: number;
  }
);

const REGION_PHRASES: Record<ShippingRegion, string> = {
  calgary: 'in Calgary',
  alberta: 'in Alberta',
  canada: 'across Canada',
};

/** Before an address is known: where the order already ships free, then the distance to the nationwide threshold. */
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
  if (progress.qualified || subtotalCents === undefined) {
    return 'Free shipping across Canada.';
  }

  const nationwide = `You’re ${formatShippingAmount(progress.remainingCents, settings.currency)} away from free shipping across Canada.`;

  if (subtotalCents >= settings.albertaFreeShippingThresholdCents) {
    return `Free shipping in Alberta. ${nationwide}`;
  }

  return subtotalCents >= settings.calgaryFreeShippingThresholdCents
    ? `Free shipping in Calgary. ${nationwide}`
    : nationwide;
}

export function FreeShippingStatus(props: FreeShippingStatusProps) {
  let headline: string | null = null;

  if (props.mode === 'contextual' && props.isFree) {
    headline = 'Free shipping unlocked.';
  } else if (props.mode === 'contextual') {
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
