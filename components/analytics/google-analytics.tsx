'use client';

import Script from 'next/script';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useHasHydrated } from '@/hooks/use-has-hydrated';
import {
  ANALYTICS_CONSENT_STORAGE_KEY,
  deactivateGoogleAnalytics,
  initializeGoogleAnalytics,
  readAnalyticsConsent,
  type TAnalyticsConsentDecision,
  trackPageView,
} from '@/lib/analytics';
import { rememberVisitSource } from '@/lib/visit-source';

interface IGoogleAnalyticsProps {
  debugMode: boolean;
  measurementId: string;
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

  useEffect(() => {
    rememberVisitSource();
    return () => deactivateGoogleAnalytics();
  }, []);

  return null;
}

function AnalyticsConsentBanner(props: { onConsent: (consent: TAnalyticsConsentDecision) => void }) {
  return (
    <div
      // Sits above the phone and tablet Add to Cart bar, so shoppers can buy before they answer,
      // and waits behind the full-screen photos.
      className="fixed inset-x-3 bottom-[calc(var(--sticky-cta-offset,0px)+0.75rem)] z-[100] mx-auto flex max-h-[50dvh] [:root:has([data-photo-viewer])_&]:z-[80] max-w-2xl flex-col rounded-2xl border border-border/70 bg-background/95 p-4 shadow-xl backdrop-blur sm:inset-x-6 sm:bottom-[calc(var(--sticky-cta-offset,0px)+1.5rem)] sm:p-5"
      role="dialog"
      aria-label="Analytics cookie preferences"
    >
      {/* Enlarged text scrolls here, so the banner never covers the page header or hides its buttons. */}
      <p className="min-h-0 overflow-y-auto text-sm leading-6 text-foreground">
        If you accept, we use Google Analytics cookies to see how our store is used, and save how you found us with
        your order.
        {' '}
        <Link href="/legal/privacy" className="underline underline-offset-4">
          Privacy policy
        </Link>
      </p>
      <div className="mt-4 flex shrink-0 gap-2 sm:justify-end">
        <Button
          type="button"
          variant="outline"
          className="h-10 flex-1 rounded-full px-3 sm:flex-none sm:px-5"
          onClick={() => props.onConsent('declined')}
        >
          Decline
        </Button>
        <Button
          type="button"
          className="h-10 flex-1 rounded-full px-3 sm:flex-none sm:px-5"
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
  const consentState = decision ?? (hasHydrated ? readAnalyticsConsent() : 'loading');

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
