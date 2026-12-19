/**
 * Order dates are shown in the customer's own time zone (`components/storefront/local-date.tsx`).
 * The server doesn't know that zone, so it renders store time first (the zone the
 * backend's order emails use) and the browser swaps in local time after hydration.
 * Display only: stored timestamps stay UTC.
 */
export const STORE_TIME_ZONE = 'America/Edmonton';

const STORE_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'medium',
  timeZone: STORE_TIME_ZONE,
});

const STORE_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: STORE_TIME_ZONE,
});

function toValidDate(value: string | null | undefined): Date | null {
  if (!value) return null;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "Dec 18, 2026", or null when the value is missing or unparseable. */
export function formatStoreDate(value: string | null | undefined): string | null {
  const date = toValidDate(value);
  return date ? STORE_DATE_FORMATTER.format(date) : null;
}

/** "Dec 18, 2026, 11:20 a.m.", or null when the value is missing or unparseable. */
export function formatStoreDateTime(value: string | null | undefined): string | null {
  const date = toValidDate(value);
  return date ? STORE_DATE_TIME_FORMATTER.format(date) : null;
}

const DATE_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: 'medium' };
const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' };

/** Same output as the store formatters, but in the browser's own time zone. */
export function formatLocalDate(
  value: string | null | undefined,
  withTime = false,
): string | null {
  const date = toValidDate(value);
  if (!date) return null;

  return new Intl.DateTimeFormat('en-CA', withTime ? DATE_TIME_OPTIONS : DATE_OPTIONS).format(date);
}
