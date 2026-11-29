import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { BrandLogo } from '@/components/layout/brand-logo';
import { StorefrontAlertProvider } from '@/components/storefront/storefront-alert-provider';

export const metadata: Metadata = { title: 'PopBox Studio Events', robots: { index: false, follow: false } };

export default function EventLayout({ children }: { children: ReactNode }) {
  return (
    <StorefrontAlertProvider>
      <header className="border-b border-border/60">
        <Link href="/event" className="mx-auto flex min-h-16 max-w-6xl items-center gap-3 px-5 text-lg font-semibold">
          <BrandLogo /> PopBox Studio
        </Link>
      </header>
      <main className="mx-auto w-full max-w-6xl px-5 py-6 sm:py-10">{children}</main>
    </StorefrontAlertProvider>
  );
}
