'use client';

import { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { PASSWORD_RECOVERY_KEY } from '@/components/auth/auth-forms';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import type { AuthConfirmType, IAuthConfirmParams } from '@/lib/auth/confirm-link';
import { createClient } from '@/lib/supabase/client';
import { completeCustomerSignIn, CUSTOMER_SIGN_IN_FAILURE_MESSAGES } from '@/lib/auth/complete-sign-in';
import { isAuthRateLimited, isAuthServiceFailure, TOO_MANY_ATTEMPTS_ERROR_MESSAGE } from '@/lib/auth/form-validation';

// The Supabase Auth email buttons link here (see popbox-studio-node
// src/services/notifications/auth-email-templates.ts) instead of the supabase.co verify URL.
// Nothing is verified until the customer presses the button: email link scanners open these
// links ahead of the customer, and an automatic verify would use up the one-time token.

const CONFIRM_COPY: Record<AuthConfirmType, { title: string; description: string; action: string }> = {
  email: {
    title: 'Confirm Your Email',
    description: 'Confirm this email address to sign in to your PopBox Studio account.',
    action: 'Confirm Email',
  },
  recovery: {
    title: 'Reset Your Password',
    description: 'Continue to choose a new password for your PopBox Studio account.',
    action: 'Continue',
  },
  email_change: {
    title: 'Confirm Your New Email',
    description: 'Confirm the new email address for your PopBox Studio account.',
    action: 'Confirm Email Change',
  },
  invite: {
    title: 'Accept Your Invitation',
    description: 'Accept the invitation to set up your PopBox Studio account.',
    action: 'Accept Invitation',
  },
};

const INVALID_LINK_MESSAGE = 'This link is invalid or expired.';
const UNREACHABLE_MESSAGE = 'We couldn’t reach the sign-in service. Your link may still work, so please try again.';

function getVerifyErrorMessage(error: unknown): string {
  if (isAuthRateLimited(error)) return TOO_MANY_ATTEMPTS_ERROR_MESSAGE;
  return isAuthServiceFailure(error) ? UNREACHABLE_MESSAGE : INVALID_LINK_MESSAGE;
}

function InvalidLinkState({ type }: { type?: AuthConfirmType }) {
  const isPasswordLink = type === 'recovery';

  return (
    <div className="space-y-6 text-center">
      <FieldError>{INVALID_LINK_MESSAGE}</FieldError>
      <Button asChild size="lg" className="w-full">
        <Link href={isPasswordLink ? '/account/forgot-password' : '/account/sign-in'}>
          {isPasswordLink ? 'Request a New Link' : 'Back to sign in'}
        </Link>
      </Button>
    </div>
  );
}

export function AuthConfirmClient({ params }: { params: IAuthConfirmParams | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState('');
  const [isAwaitingOtherEmail, setIsAwaitingOtherEmail] = useState(false);
  // Set when the link worked but the account couldn't be opened. The link can't be used twice, so only that is retried.
  const [verifiedUser, setVerifiedUser] = useState<User | null>(null);

  if (!params) {
    return <InvalidLinkState />;
  }

  const copy = CONFIRM_COPY[params.type];

  const openAccount = async (user: User) => {
    const failure = await completeCustomerSignIn(user, queryClient);
    if (failure) {
      setVerifiedUser(failure === 'unavailable' ? user : null);
      setError(CUSTOMER_SIGN_IN_FAILURE_MESSAGES[failure]);
      setIsPending(false);
      return;
    }
    router.replace(params.next);
  };

  const handleConfirm = async () => {
    if (isPending) {
      return;
    }

    setIsPending(true);
    setError('');
    if (verifiedUser) {
      await openAccount(verifiedUser);
      return;
    }

    const { data, error: verifyError } = await createClient().auth.verifyOtp({
      token_hash: params.tokenHash,
      type: params.type,
    });

    if (verifyError) {
      setError(getVerifyErrorMessage(verifyError));
      setIsPending(false);
      return;
    }

    if (!data.session) {
      // With secure email change on, Supabase waits for the link sent to the other address too.
      if (params.type === 'email_change') {
        setIsAwaitingOtherEmail(true);
      } else {
        setError(INVALID_LINK_MESSAGE);
      }
      setIsPending(false);
      return;
    }

    if (params.type === 'recovery' || params.type === 'invite') {
      window.sessionStorage.setItem(PASSWORD_RECOVERY_KEY, '1');
      router.replace('/account/reset-password');
      return;
    }

    await openAccount(data.session.user);
  };

  if (isAwaitingOtherEmail) {
    return (
      <div className="space-y-6 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Almost Done</h1>
          <p className="text-sm leading-6 text-muted-foreground" aria-live="polite">
            This address is confirmed. Open the link we sent to your other email address to finish the change.
          </p>
        </div>
        <Button asChild variant="outline" size="lg" className="w-full"><Link href="/">Continue Shopping</Link></Button>
      </div>
    );
  }

  if (error === INVALID_LINK_MESSAGE) {
    return <InvalidLinkState type={params.type} />;
  }

  return (
    <div className="space-y-6 text-center">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-sm leading-6 text-muted-foreground">{copy.description}</p>
      </div>
      <Button type="button" size="lg" className="w-full" disabled={isPending} onClick={() => void handleConfirm()}>
        {isPending ? <Spinner className="mr-2" /> : null}
        {copy.action}
      </Button>
      {error ? <FieldError>{error}</FieldError> : null}
    </div>
  );
}
