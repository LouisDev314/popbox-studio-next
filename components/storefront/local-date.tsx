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
 * hydration pass render store time; the browser then re-renders with local time.
 *
 * The browser's store time can differ from the server's: Safari words it
 * differently, and either side can have older clock-change rules. That mismatch
 * is allowed, and the key makes React replace the server's text.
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

  return (
    <span key={isBrowser ? 'local' : 'store'} suppressHydrationWarning>
      {text ?? fallback}
    </span>
  );
}
