'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useCustomerAuth } from '@/components/auth/customer-auth-provider';

/**
 * Message and actions for a guest "couldn't open" page. Signed-in customers already have an
 * account, so they're pointed at their account pages instead of being asked to sign in.
 */
export function GuestNotFoundHelp(props: {
  signedOutMessage: string;
  signedInMessage: string;
  accountHref: string;
  accountLabel: string;
}) {
  const auth = useCustomerAuth();
  const isSignedIn = auth.status === 'customer';

  return (
    <>
      <p className="mb-8 max-w-lg text-muted-foreground">
        {isSignedIn ? props.signedInMessage : props.signedOutMessage}
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button asChild className="rounded-xl">
          {isSignedIn ? (
            <Link href={props.accountHref}>{props.accountLabel}</Link>
          ) : (
            <Link href={`/account/sign-in?next=${encodeURIComponent(props.accountHref)}`}>Sign in</Link>
          )}
        </Button>
        <Button asChild variant="outline" className="rounded-xl">
          <Link href="/contact">Contact Support</Link>
        </Button>
      </div>
    </>
  );
}
