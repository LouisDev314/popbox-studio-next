import * as Sentry from '@sentry/nextjs';
import {
  filterAndSanitizeSentryEvent,
  getServerSentryDsn,
  sanitizeBreadcrumb,
  sanitizeSentryEvent,
  sanitizeSentrySpan,
  sentryEnabled,
  sentryTracesSampleRate,
} from '@/lib/sentry';

Sentry.init({
  dsn: getServerSentryDsn(),
  enabled: sentryEnabled,
  tracesSampleRate: sentryTracesSampleRate,
  sendDefaultPii: false,
  // Client reports run on a permanent 60 s interval. A pending timer stops the Cloudflare renderer
  // from hibernating, so it would be billed around the clock. Errors and traces are unaffected.
  sendClientReports: false,
  beforeSend: filterAndSanitizeSentryEvent,
  beforeSendTransaction: sanitizeSentryEvent,
  beforeBreadcrumb: sanitizeBreadcrumb,
  beforeSendSpan: sanitizeSentrySpan,
});
