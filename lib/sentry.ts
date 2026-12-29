import type { Breadcrumb, Event, EventHint } from '@sentry/nextjs';
import { isRecord } from '@/utils/is-record';

const REDACTED_VALUE = '[REDACTED]';
const BROWSER_EXTENSION_OBJECT_NOT_FOUND_PATTERN =
  /^Non-Error promise rejection captured with value: Object Not Found Matching Id:\d+, MethodName:update, ParamCount:4$/;

const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'token_hash',
  'session_id',
  'key',
  'addressproof',
  'checkout_session_id',
  'code',
  'error',
  'error_code',
  'error_description',
  // The admin order search takes a customer's name or email.
  'search',
]);
const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-goog-api-key',
  'idempotency-key',
  'x-storefront-proxy-secret',
  'x-popbox-request-path',
]);
const SENSITIVE_QUERY_VALUES = new RegExp(`((?:^|[?&])(?:${[...SENSITIVE_QUERY_KEYS].join('|')})=)[^&#\\s]+`, 'gi');
const URL_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+\-.]*:/;

export const sentryEnabled = process.env.NODE_ENV === 'production';
export const sentryTracesSampleRate = sentryEnabled ? 0.1 : 1.0;

export function getClientSentryDsn(): string | undefined {
  return sentryEnabled ? process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined : undefined;
}

export function getServerSentryDsn(): string | undefined {
  if (!sentryEnabled) {
    return undefined;
  }

  return process.env.SENTRY_DSN?.trim() || process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined;
}

export function filterAndSanitizeSentryEvent<T extends Event>(event: T, hint?: EventHint): T | null {
  const exceptionValues = event.exception?.values;
  const matchesIgnoredException = exceptionValues?.some((exception) =>
    isBrowserExtensionObjectNotFoundRejection(exception.value),
  );

  if (isBrowserExtensionObjectNotFoundRejection(event.message) || matchesIgnoredException) {
    return null;
  }

  return sanitizeSentryEvent(addFailedLinkContext(event, hint?.originalException));
}

function addFailedLinkContext<T extends Event>(event: T, originalException: unknown): T {
  if (
    typeof globalThis.Event === 'undefined'
    || typeof HTMLLinkElement === 'undefined'
    || !(originalException instanceof globalThis.Event)
    || originalException.type !== 'error'
    || !(originalException.target instanceof HTMLLinkElement)
  ) {
    return event;
  }

  const link = originalException.target;

  if (!link.getAttribute('href')?.trim()) {
    return event;
  }

  try {
    const url = new URL(link.href);

    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return event;
    }

    return {
      ...event,
      contexts: {
        ...event.contexts,
        failed_link_resource: {
          // Resource queries can include credentials or user identifiers.
          url: `${url.origin}${url.pathname}`,
          rel: link.rel,
          as: link.as,
          online: typeof navigator === 'undefined' ? undefined : navigator.onLine,
        },
      },
    };
  } catch {
    return event;
  }
}

function maskQueryValues(text: string): string {
  return text.replace(SENSITIVE_QUERY_VALUES, `$1${REDACTED_VALUE}`);
}

export function sanitizeSentryEvent<T extends Event>(event: T): T {
  let hasChanges = false;
  const nextEvent: T = { ...event };

  if (nextEvent.request) {
    const nextRequest = { ...nextEvent.request };
    const sanitizedUrl = sanitizeUrlValue(nextRequest.url);

    if (sanitizedUrl !== nextRequest.url) {
      nextRequest.url = sanitizedUrl;
      hasChanges = true;
    }

    if (isStringRecord(nextRequest.headers)) {
      const sanitizedHeaders = sanitizeHeaders(nextRequest.headers);

      if (sanitizedHeaders !== nextRequest.headers) {
        nextRequest.headers = sanitizedHeaders;
        hasChanges = true;
      }
    }

    // Cookies can open an account or a guest's order, and bodies hold what customers type.
    if (nextRequest.cookies !== undefined || nextRequest.data !== undefined) {
      delete nextRequest.cookies;
      delete nextRequest.data;
      hasChanges = true;
    }

    if (typeof nextRequest.query_string === 'string') {
      nextRequest.query_string = maskQueryValues(nextRequest.query_string);
      hasChanges = true;
    }
    nextEvent.request = nextRequest;
  }

  const nextjsContext = nextEvent.contexts?.nextjs;
  if (typeof nextjsContext?.request_path === 'string') {
    nextEvent.contexts = {
      ...nextEvent.contexts,
      nextjs: { ...nextjsContext, request_path: maskQueryValues(nextjsContext.request_path) },
    };
    hasChanges = true;
  }

  if (typeof nextEvent.transaction === 'string') {
    const sanitizedTransaction = sanitizeUrlValue(nextEvent.transaction);

    if (sanitizedTransaction !== nextEvent.transaction) {
      nextEvent.transaction = sanitizedTransaction;
      hasChanges = true;
    }
  }

  if (Array.isArray(nextEvent.breadcrumbs)) {
    let breadcrumbsChanged = false;
    const sanitizedBreadcrumbs = nextEvent.breadcrumbs.map((breadcrumb) => {
      const sanitizedBreadcrumb = sanitizeBreadcrumb(breadcrumb);

      if (sanitizedBreadcrumb !== breadcrumb) {
        breadcrumbsChanged = true;
      }

      return sanitizedBreadcrumb;
    });

    if (breadcrumbsChanged) {
      nextEvent.breadcrumbs = sanitizedBreadcrumbs;
      hasChanges = true;
    }
  }

  return hasChanges ? nextEvent : event;
}

export function sanitizeSentrySpan<T extends { data?: Record<string, unknown>; description?: string }>(span: T): T {
  const data = span.data;
  if (data) {
    for (const field of ['url.full', 'url', 'http.url']) {
      if (typeof data[field] === 'string') data[field] = sanitizeUrlValue(data[field]);
    }
    // Private links are in several other fields, such as the request's target and headers.
    for (const [field, value] of Object.entries(data)) {
      if (typeof value === 'string') data[field] = maskQueryValues(value);
    }
  }
  if (typeof span.description === 'string' && /googleapis\.com|maps\.google/.test(span.description)) {
    span.description = span.description.replace(/https?:\/\/[^\s]+/g, (value) => sanitizeUrlValue(value) ?? value);
  }
  return span;
}

export function sanitizeBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  let hasChanges = false;
  const nextBreadcrumb: Breadcrumb = { ...breadcrumb };

  if (typeof nextBreadcrumb.message === 'string') {
    const sanitizedMessage = sanitizeUrlValue(nextBreadcrumb.message);

    if (sanitizedMessage !== nextBreadcrumb.message) {
      nextBreadcrumb.message = sanitizedMessage;
      hasChanges = true;
    }
  }

  if (isRecord(nextBreadcrumb.data)) {
    const sanitizedData = sanitizeBreadcrumbData(nextBreadcrumb.data);

    if (sanitizedData !== nextBreadcrumb.data) {
      nextBreadcrumb.data = sanitizedData;
      hasChanges = true;
    }
  }

  return hasChanges ? nextBreadcrumb : breadcrumb;
}

function sanitizeBreadcrumbData(data: Record<string, unknown>): Record<string, unknown> {
  let hasChanges = false;
  const nextData: Record<string, unknown> = { ...data };

  for (const key of SENSITIVE_QUERY_KEYS) {
    if (key in nextData && nextData[key] !== REDACTED_VALUE) {
      nextData[key] = REDACTED_VALUE;
      hasChanges = true;
    }
  }

  for (const key of ['url', 'to', 'from']) {
    const value = nextData[key];

    if (typeof value === 'string') {
      const sanitizedValue = sanitizeUrlValue(value);

      if (sanitizedValue !== value) {
        nextData[key] = sanitizedValue;
        hasChanges = true;
      }
    }
  }

  return hasChanges ? nextData : data;
}

function sanitizeHeaders(headers: Record<string, string>): Record<string, string> {
  let hasChanges = false;
  const nextHeaders: Record<string, string> = { ...headers };

  for (const [key, value] of Object.entries(nextHeaders)) {
    const name = key.toLowerCase();
    const sanitizedValue = SENSITIVE_HEADER_KEYS.has(name)
      ? REDACTED_VALUE
      : name === 'referer' ? sanitizeUrlValue(value) ?? value : value;

    if (sanitizedValue !== value) {
      nextHeaders[key] = sanitizedValue;
      hasChanges = true;
    }
  }

  return hasChanges ? nextHeaders : headers;
}

function sanitizeUrlValue(value: string | undefined): string | undefined {
  if (!value) {
    return value;
  }

  try {
    const isAbsoluteUrl = URL_SCHEME_PATTERN.test(value);
    const isProtocolRelativeUrl = value.startsWith('//');
    const url = new URL(value, 'https://sentry.invalid');
    let hasChanges = false;
    if (/^(?:maps\.googleapis\.com|places\.googleapis\.com|addressvalidation\.googleapis\.com|maps\.gstatic\.com)$/.test(url.hostname) && url.search) {
      url.search = '';
      hasChanges = true;
    }

    for (const key of SENSITIVE_QUERY_KEYS) {
      if (url.searchParams.has(key)) {
        url.searchParams.set(key, REDACTED_VALUE);
        hasChanges = true;
      }
    }

    if (!hasChanges) {
      return value;
    }

    if (isAbsoluteUrl) {
      return url.toString();
    }

    if (isProtocolRelativeUrl) {
      return `//${url.host}${url.pathname}${url.search}${url.hash}`;
    }

    if (value.startsWith('?')) {
      return `${url.search}${url.hash}`;
    }

    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return value;
  }
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string');
}

function isBrowserExtensionObjectNotFoundRejection(value: unknown): value is string {
  return typeof value === 'string' && BROWSER_EXTENSION_OBJECT_NOT_FOUND_PATTERN.test(value);
}
