import { Suspense, type ReactNode } from 'react';
import { GoogleAnalytics } from '@/components/analytics/google-analytics';
import { CustomerAuthProvider } from '@/components/auth/customer-auth-provider';
import { BackToTopButton } from '@/components/layout/back-to-top-button';
import { StoreFooter } from '@/components/layout/store-footer';
import { StoreHeader, StoreHeaderFallback } from '@/components/layout/store-header';
import { FooterEmailSignup } from '@/components/storefront/footer-email-signup';
import { StorefrontAlertProvider } from '@/components/storefront/storefront-alert-provider';
import { Toaster } from '@/components/ui/sonner';
import getPublicEnvConfig from '@/configs/public-env';
import { getPublicEmailAlertsEnabled } from '@/lib/api/public-storefront';

interface IStorefrontShellProps {
  children: ReactNode;
}

async function FooterEmailSignupIfOpen() {
  return await getPublicEmailAlertsEnabled() ? <FooterEmailSignup /> : null;
}

/**
 * Storefront chrome: header, footer, customer providers and analytics.
 * Shared by the store layout and the root 404, so an unmatched URL still looks like the store.
 */
export function StorefrontShell(props: IStorefrontShellProps) {
  const publicEnv = getPublicEnvConfig();
  const storefront = !publicEnv.isSiteOpen ? (
    <main>
      <div className="flex min-h-screen items-center justify-center text-xl">
      🚧 Coming Soon
      </div>
    </main>
  ) : (
    <CustomerAuthProvider>
      <StorefrontAlertProvider>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-full focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
        >
          Skip to content
        </a>
        <Suspense fallback={<StoreHeaderFallback />}>
          <StoreHeader />
        </Suspense>
        <Toaster />
        <main id="main-content" tabIndex={-1} className="flex-1 w-full flex flex-col focus:outline-none">
          {props.children}
        </main>
        <StoreFooter emailSignup={<Suspense fallback={null}><FooterEmailSignupIfOpen /></Suspense>} />
        <BackToTopButton />
      </StorefrontAlertProvider>
    </CustomerAuthProvider>
  );

  return (
    <>
      {storefront}
      {publicEnv.isGoogleAnalyticsEnabled ? (
        <GoogleAnalytics
          debugMode={publicEnv.gaDebugMode}
          measurementId={publicEnv.gaMeasurementId}
        />
      ) : null}
    </>
  );
}
