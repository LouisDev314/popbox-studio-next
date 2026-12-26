import type { IVisitSource } from '@/interfaces/checkout';
import { PAYMENT_PAGE_HOSTNAME, readAnalyticsConsent } from '@/lib/analytics';

const VISIT_SOURCE_STORAGE_KEY = 'popbox_visit_source';
const VISIT_SOURCE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
// Mirrors the backend limit (`src/schemas/checkout.ts`), which drops anything longer.
const MAX_TAG_LENGTH = 100;

// Pages a shopper passes through while signing in, paying or reading our emails.
const PASS_THROUGH_HOST_PATTERN = /^(?:accounts\.google\.com|com\.google\.android\.gm|(?:mail|outlook)\..+|.+\.supabase\.co)$/;

// These apps often open links without saying where the visit came from, but their built-in browsers name the app.
const IN_APP_BROWSERS: Array<[pattern: RegExp, source: string]> = [
  [/Instagram/, 'instagram'],
  [/TikTok|musical_ly|BytedanceWebview/i, 'tiktok'],
  [/FBAN|FBAV/, 'facebook'],
];

interface ILandingSource {
  /** Only known from the in-app browser, so it never replaces a saved source. */
  isGuess?: boolean;
  value: IVisitSource;
}

function readTag(params: URLSearchParams, name: string): string | null {
  const value = params.get(name)?.trim();
  return value && value.length <= MAX_TAG_LENGTH ? value : null;
}

function readReferrerHost(): string | null {
  try {
    const host = new URL(document.referrer).hostname.replace(/^www\./, '');
    const isPassThrough = host === window.location.hostname.replace(/^www\./, '')
      || host === PAYMENT_PAGE_HOSTNAME
      || PASS_THROUGH_HOST_PATTERN.test(host);

    return host && !isPassThrough && host.length <= MAX_TAG_LENGTH ? host : null;
  } catch {
    return null;
  }
}

function readLandingSource(): ILandingSource | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const params = new URLSearchParams(window.location.search);
  const taggedSource = readTag(params, 'utm_source');

  if (taggedSource) {
    return {
      value: {
        source: taggedSource,
        medium: readTag(params, 'utm_medium'),
        campaign: readTag(params, 'utm_campaign'),
        content: readTag(params, 'utm_content'),
      },
    };
  }

  const referrerHost = readReferrerHost();

  if (referrerHost) {
    return { value: { source: referrerHost } };
  }

  const inAppSource = IN_APP_BROWSERS.find(([pattern]) => pattern.test(window.navigator.userAgent))?.[1];
  return inAppSource ? { isGuess: true, value: { source: inAppSource } } : null;
}

// Read once per document load, so accepting analytics after browsing around still credits the link.
let landingSource = readLandingSource();

function readSavedSource(): IVisitSource | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(VISIT_SOURCE_STORAGE_KEY) ?? 'null') as {
      savedAt?: unknown;
      value?: IVisitSource;
    } | null;

    return typeof saved?.savedAt === 'number'
      && Date.now() - saved.savedAt < VISIT_SOURCE_MAX_AGE_MS
      && typeof saved.value?.source === 'string'
      ? saved.value
      : null;
  } catch {
    return null;
  }
}

/** Keeps the latest known source for 30 days. Call only after the shopper accepts analytics. */
export function rememberVisitSource(): void {
  if (!landingSource || (landingSource.isGuess && readSavedSource())) {
    return;
  }

  try {
    window.localStorage.setItem(VISIT_SOURCE_STORAGE_KEY, JSON.stringify({
      savedAt: Date.now(),
      value: landingSource.value,
    }));
  } catch {
    // The order is then shown as direct.
  }
}

/** The source to save with an order, or null unless the shopper accepted analytics. */
export function getVisitSource(): IVisitSource | null {
  return readAnalyticsConsent() === 'accepted' ? readSavedSource() ?? { source: 'direct' } : null;
}

export function resetVisitSourceForTests(): void {
  landingSource = readLandingSource();
}
