import type { Metadata } from 'next';
import { type ReactNode } from 'react';
import './globals.css';
import { AppProviders } from '@/components/app-providers';
import getPublicEnvConfig from '@/configs/public-env';
import { OperationalAnalytics } from '@/components/analytics/google-analytics';
import {
  BRAND_NAME,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_SITE_DESCRIPTION,
  getDefaultRobots,
} from '@/lib/seo';

export const metadata: Metadata = {
  metadataBase: new URL(getPublicEnvConfig().siteUrl),
  title: {
    default: 'PopBox Studio | Anime Merchandise, Collectibles & Ichiban Kuji',
    template: '%s | PopBox Studio',
  },
  description: DEFAULT_SITE_DESCRIPTION,
  applicationName: BRAND_NAME,
  manifest: '/manifest.webmanifest',
  openGraph: {
    title: BRAND_NAME,
    description: DEFAULT_SITE_DESCRIPTION,
    siteName: BRAND_NAME,
    locale: 'en_CA',
    type: 'website',
    images: [
      {
        url: DEFAULT_OG_IMAGE_PATH,
        width: 1200,
        height: 630,
        alt: BRAND_NAME,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: BRAND_NAME,
    description: DEFAULT_SITE_DESCRIPTION,
    images: [
      {
        url: DEFAULT_OG_IMAGE_PATH,
        width: 1200,
        height: 630,
        alt: BRAND_NAME,
      },
    ],
  },
  robots: getDefaultRobots(),
};

interface IRootLayoutProps {
  children: ReactNode;
}

export default function RootLayout(props: Readonly<IRootLayoutProps>) {
  const publicEnv = getPublicEnvConfig();

  return (
    <html lang="en-CA" data-popbox-build={process.env.POPBOX_BUILD_COMMIT} suppressHydrationWarning>
      <body className="min-h-screen flex flex-col antialiased">
        <AppProviders>
          {props.children}
        </AppProviders>
        {process.env.VERCEL === '1' && publicEnv.isGoogleAnalyticsEnabled ? (
          <OperationalAnalytics />
        ) : null}
      </body>
    </html>
  );
}
