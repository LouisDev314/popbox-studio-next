import type { Metadata } from 'next';
import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { ResetPasswordForm } from '@/components/auth/auth-forms';

export const metadata: Metadata = { title: 'Reset password' };

export default function ResetPasswordPage() {
  return <AuthSplitLayout title="Reset Password"><ResetPasswordForm /></AuthSplitLayout>;
}
