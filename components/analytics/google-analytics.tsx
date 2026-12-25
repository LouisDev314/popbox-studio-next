'use client';

import Script from 'next/script';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useHasHydrated } from '@/hooks/use-has-hydrated';
import {
  deactivateGoogleAnalytics,
  initializeGoogleAnalytics,
  trackPageView,
} from '@/lib/analytics';

const ANALYTICS_CONSENT_STORAGE_KEY = 'popbox_analytics_consent';

type TAnalyticsConsentDecision = 'accepted' | 'declined';

interface IGoogleAnalyticsProps {
  debugMode: boolean;
  measurementId: string;
}

function isConsentDecision(value: unknown): value is TAnalyticsConsentDecision {
  return value === 'accepted' || value === 'declined';
}

function readConsent(): TAnalyticsConsentDecision | 'unset' {
  try {
    const value = window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY);
    return isConsentDecision(value) ? value : 'unset';
  } catch {
    return 'unset';
  }
}

function GoogleAnalyticsPageViews(props: IGoogleAnalyticsProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastRouteKey = useRef<string | null>(null);

  useEffect(() => {
    initializeGoogleAnalytics(props.measurementId, props.debugMode);

    const routeKey = `${pathname}?${searchParams.toString()}`;

    if (lastRouteKey.current === routeKey) {
      return;
    }

    lastRouteKey.current = routeKey;
    trackPageView(pathname);
  }, [pathname, props.debugMode, props.measurementId, searchParams]);

  useEffect(() => () => deactivateGoogleAnalytics(), []);

  return null;
}

function AnalyticsConsentBanner(props: { onConsent: (consent: TAnalyticsConsentDecision) => void }) {
  return (
    <div
      className="fixed inset-x-3 bottom-3 z-[100] mx-auto max-w-2xl rounded-2xl border border-border/70 bg-background/95 p-4 shadow-xl backdrop-blur sm:inset-x-6 sm:bottom-6 sm:p-5"
      role="dialog"
      aria-label="Analytics cookie preferences"
    >
      <p className="text-sm leading-6 text-foreground">
        If you choose Accept, Google Analytics uses cookies to help us understand how visitors use our storefront.
        {' '}
        <Link href="/legal/privacy" className="underline underline-offset-4">
          Privacy policy
        </Link>
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          className="h-10 rounded-full px-5"
          onClick={() => props.onConsent('declined')}
        >
          Decline
        </Button>
        <Button
          type="button"
          className="h-10 rounded-full px-5"
          onClick={() => props.onConsent('accepted')}
        >
          Accept
        </Button>
      </div>
    </div>
  );
}

export function GoogleAnalytics(props: IGoogleAnalyticsProps) {
  const hasHydrated = useHasHydrated();
  const [decision, setDecision] = useState<TAnalyticsConsentDecision | null>(null);
  const consentState = decision ?? (hasHydrated ? readConsent() : 'loading');

  const updateConsent = (nextConsent: TAnalyticsConsentDecision) => {
    try {
      window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, nextConsent);
    } catch {
      // Consent remains valid for this page even when persistent storage is unavailable.
    }

    setDecision(nextConsent);
  };

  return (
    <>
      {consentState === 'unset' ? <AnalyticsConsentBanner onConsent={updateConsent} /> : null}
      {consentState === 'accepted' ? (
        <>
          <Script
            id="popbox-google-analytics"
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(props.measurementId)}`}
            strategy="afterInteractive"
          />
          <GoogleAnalyticsPageViews {...props} />
        </>
      ) : null}
    </>
  );
}
