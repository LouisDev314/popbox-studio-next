/**
 * Order dates are shown in the store's own timezone, the same one the backend's
 * order emails use (`src/services/notifications`), so a page and its email agree
 * and the server and browser render identical text (no hydration mismatch).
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
