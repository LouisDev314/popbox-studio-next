import type {
  IFreeShippingProgress,
  IShippingSettings,
  ShippingRegion,
} from '@/interfaces/shipping';
import { isRecord } from '@/utils/is-record';

// Public storefront fallbacks are atomic: never combine a partial remote policy
// with local values because that can produce an invalid threshold order.
export const DEFAULT_SHIPPING_SETTINGS: Readonly<IShippingSettings> = Object.freeze({
  flatShippingCents: 1599,
  calgaryFreeShippingThresholdCents: 7700,
  albertaFreeShippingThresholdCents: 8800,
  freeShippingThresholdCents: 14900,
  currency: 'CAD',
});

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0;
}

export function isShippingRegion(value: unknown): value is ShippingRegion {
  return value === 'calgary' || value === 'alberta' || value === 'canada';
}

export function isValidShippingSettings(value: unknown): value is IShippingSettings {
  if (!isRecord(value)) {
    return false;
  }

  const flatShippingCents = value.flatShippingCents;
  const calgaryFreeShippingThresholdCents = value.calgaryFreeShippingThresholdCents;
  const albertaFreeShippingThresholdCents = value.albertaFreeShippingThresholdCents;
  const freeShippingThresholdCents = value.freeShippingThresholdCents;

  if (
    !isNonNegativeInteger(flatShippingCents)
    || !isNonNegativeInteger(calgaryFreeShippingThresholdCents)
    || !isNonNegativeInteger(albertaFreeShippingThresholdCents)
    || !isNonNegativeInteger(freeShippingThresholdCents)
    || value.currency !== 'CAD'
    || calgaryFreeShippingThresholdCents > albertaFreeShippingThresholdCents
    || albertaFreeShippingThresholdCents > freeShippingThresholdCents
  ) {
    return false;
  }

  return true;
}

export function normalizePublicShippingSettings(value: unknown): IShippingSettings {
  if (!isValidShippingSettings(value)) {
    return { ...DEFAULT_SHIPPING_SETTINGS };
  }

  return {
    flatShippingCents: value.flatShippingCents,
    calgaryFreeShippingThresholdCents: value.calgaryFreeShippingThresholdCents,
    albertaFreeShippingThresholdCents: value.albertaFreeShippingThresholdCents,
    freeShippingThresholdCents: value.freeShippingThresholdCents,
    currency: 'CAD',
  };
}

export function calculateFreeShippingProgress(params: {
  eligibleSubtotalCents: number;
  region: unknown;
  thresholdCents: unknown;
}): IFreeShippingProgress | null {
  if (
    !isNonNegativeInteger(params.eligibleSubtotalCents)
    || !isNonNegativeInteger(params.thresholdCents)
    || !isShippingRegion(params.region)
  ) {
    return null;
  }

  const remainingCents = Math.max(
    params.thresholdCents - params.eligibleSubtotalCents,
    0,
  );

  return {
    thresholdCents: params.thresholdCents,
    remainingCents,
    qualified: remainingCents === 0,
    region: params.region,
  };
}

/** Only https tracking links are shown, so a bad carrier value can't become a javascript: link. */
export function getSafeTrackingUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

const CARRIER_TRACKING_PAGES: ReadonlyArray<{ match: RegExp; build: (trackingNumber: string) => string }> = [
  { match: /canada\s*post|postes\s*canada/i, build: (n) => `https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=${n}` },
  { match: /purolator/i, build: (n) => `https://www.purolator.com/en/shipping/tracker?pin=${n}` },
  { match: /\bups\b/i, build: (n) => `https://www.ups.com/track?loc=en_CA&tracknum=${n}` },
  { match: /fedex/i, build: (n) => `https://www.fedex.com/fedextrack/?trknbr=${n}` },
  { match: /\bdhl\b/i, build: (n) => `https://www.dhl.com/ca-en/home/tracking.html?tracking-id=${n}&submit=1` },
];

/**
 * The tracking page for a shipment: the link saved on the order if there is one,
 * otherwise the carrier's own tracking page with the number filled in.
 */
export function getTrackingUrl(shipment: {
  carrierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
}): string | null {
  const savedUrl = getSafeTrackingUrl(shipment.trackingUrl);
  if (savedUrl) return savedUrl;

  const trackingNumber = shipment.trackingNumber?.trim();
  const carrierName = shipment.carrierName;
  if (!trackingNumber || !carrierName) return null;

  const carrier = CARRIER_TRACKING_PAGES.find((entry) => entry.match.test(carrierName));
  return carrier ? carrier.build(encodeURIComponent(trackingNumber)) : null;
}

/** Whole-dollar amounts drop the cents ("$110"); others keep them ("$27.01"). */
export function formatShippingAmount(cents: number, currency = 'CAD') {
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}
