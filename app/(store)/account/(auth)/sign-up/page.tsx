import type { Metadata } from 'next';
import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { SignUpForm } from '@/components/auth/auth-forms';
import { redirectAuthenticatedAccountUser } from '@/lib/auth/customer-session';
import { validateInternalNext } from '@/lib/auth/redirects';

export const metadata: Metadata = { title: 'Create account' };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next: requestedNext } = await searchParams;
  const next = validateInternalNext(requestedNext);
  await redirectAuthenticatedAccountUser(next);
  return <AuthSplitLayout title="Create your account"><SignUpForm next={next} /></AuthSplitLayout>;
}
