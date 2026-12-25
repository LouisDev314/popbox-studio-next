import type { User } from '@supabase/supabase-js';
import type { QueryClient } from '@tanstack/react-query';
import MutationConfigs from '@/configs/api/mutation-config';
import { getAccountProfileQueryOptions } from '@/lib/auth/account-profile-query';
import { buildMissingGoogleNamePatch, getGoogleProfileName } from '@/lib/auth/google-profile';
import { clearPendingConfirmationState } from '@/lib/auth/pending-confirmation';
import { createClient } from '@/lib/supabase/client';
import { getAccountApiErrorCode, type AccountApiErrorCode } from '@/utils/api-errors';

type CustomerSignInFailure = 'rejected' | 'unavailable';

export const CUSTOMER_SIGN_IN_FAILURE_MESSAGES: Record<CustomerSignInFailure, string> = {
  rejected: 'This sign-in is not available for customer accounts.',
  unavailable: 'We could not open your account right now. Please try again.',
};

// Signing in again can't fix these, so the Supabase session is dropped too.
const REJECTED_ACCOUNT_CODES = new Set<AccountApiErrorCode | null>([
  'ACCOUNT_OWNERSHIP_CONFLICT',
  'CUSTOMER_ACCOUNT_REQUIRED',
  'EMAIL_NOT_VERIFIED',
]);

/**
 * Finishes a customer sign-in once Supabase has a session: loads (and so reconciles) the
 * customer profile, fills a missing name from Google, and clears the pending sign-up state.
 * Returns why it failed, or null when the caller can redirect.
 */
export async function completeCustomerSignIn(
  user: User,
  queryClient: QueryClient,
  reportError?: (stage: 'account_profile' | 'profile_metadata_sync', error: unknown) => void,
): Promise<CustomerSignInFailure | null> {
  try {
    const profileResponse = await queryClient.fetchQuery(getAccountProfileQueryOptions(user.id));
    const patch = buildMissingGoogleNamePatch(profileResponse.data.data, getGoogleProfileName(user));
    if (Object.keys(patch).length > 0) {
      try {
        await MutationConfigs.patchAccountProfile(patch);
      } catch (error) {
        // A successful login is not blocked by optional profile synchronization.
        reportError?.('profile_metadata_sync', error);
      }
    }
    clearPendingConfirmationState();
    return null;
  } catch (error) {
    reportError?.('account_profile', error);
    if (!REJECTED_ACCOUNT_CODES.has(getAccountApiErrorCode(error))) {
      return 'unavailable';
    }
    await createClient().auth.signOut({ scope: 'local' });
    return 'rejected';
  }
}
