'use client';

import type { ReactNode } from 'react';
import { useCustomerAuth } from '@/components/auth/customer-auth-provider';

/**
 * Shows the account invite only to visitors who aren't signed in. It renders while auth is still
 * resolving, so signed-out visitors (most home traffic) never see the page shift.
 */
export function StorefrontWelcomeGate(props: { children: ReactNode }) {
  const auth = useCustomerAuth();

  if (auth.status !== 'resolving' && auth.status !== 'signedOut') {
    return null;
  }

  return props.children;
}
