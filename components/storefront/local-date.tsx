'use client';

import { useSyncExternalStore } from 'react';
import { formatLocalDate, formatStoreDate, formatStoreDateTime } from '@/utils/store-date';

function subscribe() {
  return () => {};
}

type LocalDateProps = {
  value: string | null | undefined;
  /** Include the time ("Dec 18, 2026, 1:20 p.m."). */
  withTime?: boolean;
  /** Shown when the value is missing or unparseable. */
  fallback?: string;
};

/**
 * Renders a timestamp in the customer's own time zone. The server and the
 * hydration pass render store time (identical text, no mismatch); the browser
 * then re-renders with local time.
 */
export function LocalDate({ value, withTime = false, fallback = '' }: LocalDateProps) {
  const isBrowser = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  const text = isBrowser
    ? formatLocalDate(value, withTime)
    : withTime
      ? formatStoreDateTime(value)
      : formatStoreDate(value);

  return text ?? fallback;
}
