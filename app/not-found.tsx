import type { Metadata } from 'next';
import { StorefrontShell } from '@/components/layout/storefront-shell';
import { StoreNotFound } from '@/components/store/store-not-found';

export const metadata: Metadata = {
  title: 'Page not found',
  robots: { index: false, follow: false },
};

// Unmatched URLs render here, outside every route group, so this wraps itself in the store chrome.
export default function RootNotFound() {
  return (
    <StorefrontShell>
      <StoreNotFound />
    </StorefrontShell>
  );
}
