import type { IVisitSource } from '@/interfaces/checkout';
import type {
  IAdminOrderIdentity,
  IAdminOrderShipmentUpdate,
  IShipment,
} from '@/interfaces/order';
import { toNullableText } from '@/utils/admin';

export const buildAdminOrderPath = (adminOrderId: string) => `/admin/orders/${adminOrderId}`;

export const getAdminOrderId = (order: Pick<IAdminOrderIdentity, 'id' | 'publicId'>) => {
  const adminOrderId = order.id?.trim();

  if (!adminOrderId) {
    throw new Error(`Missing internal admin order id for order ${order.publicId}`);
  }

  return adminOrderId;
};

const VISIT_SOURCE_LABELS: Array<[pattern: RegExp, label: string]> = [
  [/^direct$/, 'Direct'],
  [/^google$|(?:^|\.)google\.[a-z]{2,3}(?:\.[a-z]{2})?$|^com\.google\.android\./, 'Google'],
  [/^(?:instagram|ig)$|(?:^|\.)instagram\.com$/, 'Instagram'],
  [/^tiktok$|(?:^|\.)tiktok\.com$/, 'TikTok'],
  [/^(?:facebook|fb)$|(?:^|\.)facebook\.com$/, 'Facebook'],
  [/^threads$|(?:^|\.)threads\.(?:com|net)$/, 'Threads'],
  [/^(?:x|twitter|t\.co)$|(?:^|\.)(?:x|twitter)\.com$/, 'X'],
  [/^youtube$|(?:^|\.)youtube\.com$/, 'YouTube'],
  [/^reddit$|(?:^|\.)reddit\.com$/, 'Reddit'],
  [/^bing$|(?:^|\.)bing\.com$/, 'Bing'],
  [/^duckduckgo$|(?:^|\.)duckduckgo\.com$/, 'DuckDuckGo'],
  [/^chatgpt$|(?:^|\.)chatgpt\.com$/, 'ChatGPT'],
];

/** The platform's name, or the source as it was recorded when it isn't a known one. */
export function getVisitSourceLabel({ source }: IVisitSource): string {
  const normalizedSource = source.trim().toLowerCase();
  return VISIT_SOURCE_LABELS.find(([pattern]) => pattern.test(normalizedSource))?.[1] ?? source;
}

export interface IShipmentFormValues {
  carrierName: string;
  trackingNumber: string;
  trackingUrl: string;
}

export function normalizeTrackingUrl(value: string | null | undefined): string | null {
  const normalizedValue = typeof value === 'string' ? toNullableText(value) : null;

  if (!normalizedValue) {
    return null;
  }

  try {
    const parsedUrl = new URL(normalizedValue);

    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return null;
    }

    return parsedUrl.toString();
  } catch {
    return null;
  }
}

/** True when something was typed that is not a usable web link. */
export function isInvalidTrackingUrl(value: string): boolean {
  return toNullableText(value) !== null && normalizeTrackingUrl(value) === null;
}

export function buildShipmentUpdatePayload(
  shipmentForm: IShipmentFormValues,
  shipment: IShipment | null,
): IAdminOrderShipmentUpdate {
  const nextCarrierName = toNullableText(shipmentForm.carrierName);
  const nextTrackingNumber = toNullableText(shipmentForm.trackingNumber);
  const nextTrackingUrl = normalizeTrackingUrl(shipmentForm.trackingUrl);
  const currentTrackingUrl = normalizeTrackingUrl(shipment?.trackingUrl);
  const payload: IAdminOrderShipmentUpdate = {};

  if (nextCarrierName !== (shipment?.carrierName ?? null)) {
    payload.carrierName = nextCarrierName;
  }

  if (nextTrackingNumber !== (shipment?.trackingNumber ?? null)) {
    payload.trackingNumber = nextTrackingNumber;
  }

  if (nextTrackingUrl !== currentTrackingUrl) {
    payload.trackingUrl = nextTrackingUrl;
  }

  return payload;
}
