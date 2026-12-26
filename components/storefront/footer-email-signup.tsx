'use client';

import { usePathname } from 'next/navigation';
import { EmailSignupForm } from '@/components/storefront/email-signup-form';

// The cart asks for an email of its own, and /subscribe already has this form.
const HIDDEN_PATHS = /^\/(cart|checkout|subscribe)(\/|$)/;

export function FooterEmailSignup() {
  const pathname = usePathname();

  if (pathname && HIDDEN_PATHS.test(pathname)) {
    return null;
  }

  return (
    <div className="mt-6 max-w-sm">
      <h2 className="text-sm font-semibold text-foreground">New kuji, by email</h2>
      <p className="mt-1 mb-3 text-sm leading-6 text-muted-foreground">
        We’ll email you when new Ichiban Kuji arrive. Unsubscribe any time.
      </p>
      <EmailSignupForm
        label="Email for new kuji alerts"
        submitLabel="Sign up"
        target={{ topic: 'new_kuji', source: 'footer' }}
      />
    </div>
  );
}
