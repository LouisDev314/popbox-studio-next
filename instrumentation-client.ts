import * as Sentry from '@sentry/nextjs';
import {
  filterAndSanitizeSentryEvent,
  getClientSentryDsn,
  sanitizeBreadcrumb,
  sanitizeGoogleSpan,
  sanitizeSentryEvent,
  sentryEnabled,
  sentryTracesSampleRate,
} from '@/lib/sentry';
import { installBackButtonGuard } from '@/lib/unsaved-changes';

Sentry.init({
  dsn: getClientSentryDsn(),
  enabled: sentryEnabled,
  tracesSampleRate: sentryTracesSampleRate,
  sendDefaultPii: false,
  beforeSend: filterAndSanitizeSentryEvent,
  beforeSendTransaction: sanitizeSentryEvent,
  beforeBreadcrumb: sanitizeBreadcrumb,
  beforeSendSpan: sanitizeGoogleSpan,
});

// Must run before the Next.js router starts listening for the Back button.
installBackButtonGuard();

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
