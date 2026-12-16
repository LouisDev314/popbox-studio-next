import { validateInternalNext } from '@/lib/auth/redirects';

// The Supabase Auth email buttons open /auth/confirm with these query values (see
// popbox-studio-node src/services/notifications/auth-email-templates.ts):
//   token_hash   {{ .TokenHash }}, verified with supabase.auth.verifyOtp
//   type         the verifyOtp type of the email
//   redirect_to  {{ .RedirectTo }}, the redirect URL the storefront passed to Supabase

export const AUTH_CONFIRM_TYPES = ['email', 'recovery', 'email_change', 'invite'] as const;

export type AuthConfirmType = (typeof AUTH_CONFIRM_TYPES)[number];

export interface IAuthConfirmParams {
  tokenHash: string;
  type: AuthConfirmType;
  next: string;
}

function isAuthConfirmType(value: string | null): value is AuthConfirmType {
  return AUTH_CONFIRM_TYPES.some((type) => type === value);
}

/**
 * `redirect_to` is e.g. `https://www.popboxstudio.com/auth/callback?next=%2Faccount%2Forders`.
 * Only its `next` path is used, and only when it is a safe internal path.
 */
function getNextFromRedirect(redirectTo: string | null): string {
  if (!redirectTo) {
    return validateInternalNext(null);
  }

  try {
    return validateInternalNext(new URL(redirectTo).searchParams.get('next'));
  } catch {
    return validateInternalNext(null);
  }
}

export function parseAuthConfirmParams(params: URLSearchParams): IAuthConfirmParams | null {
  const tokenHash = params.get('token_hash')?.trim();
  const type = params.get('type');

  if (!tokenHash || !isAuthConfirmType(type)) {
    return null;
  }

  return { tokenHash, type, next: getNextFromRedirect(params.get('redirect_to')) };
}
