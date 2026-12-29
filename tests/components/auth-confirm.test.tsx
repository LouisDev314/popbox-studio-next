import { AxiosError, AxiosHeaders } from 'axios';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthConfirmClient } from '@/components/auth/auth-confirm';
import type { IAuthConfirmParams } from '@/lib/auth/confirm-link';

const authMocks = vi.hoisted(() => ({
  signOut: vi.fn(),
  verifyOtp: vi.fn(),
}));

const navigationMocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
}));

const queryMocks = vi.hoisted(() => ({
  fetchQuery: vi.fn(),
}));

const accountMocks = vi.hoisted(() => ({
  patchAccountProfile: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => ({
  queryOptions: <T,>(options: T) => options,
  useQueryClient: () => queryMocks,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => navigationMocks,
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: authMocks }),
}));

vi.mock('@/configs/api/query-config', () => ({
  default: { fetchAccountProfile: vi.fn() },
}));

vi.mock('@/configs/api/mutation-config', () => ({
  default: { patchAccountProfile: accountMocks.patchAccountProfile },
}));

const session = { access_token: 'token', user: { id: 'customer-user-id', identities: [] } };
const profile = {
  data: {
    data: {
      account: { id: 'customer-user-id', email: 'customer@example.com', emailVerified: true, createdAt: '2026-07-15T00:00:00Z' },
      profile: { firstName: 'Ada', lastName: 'Lovelace', phone: null },
    },
  },
};

const linkParams = (overrides: Partial<IAuthConfirmParams> = {}): IAuthConfirmParams => ({
  tokenHash: 'token-hash',
  type: 'email',
  next: '/account/orders',
  ...overrides,
});

describe('AuthConfirmClient', () => {
  beforeEach(() => {
    Object.values(authMocks).forEach((mock) => mock.mockReset());
    Object.values(navigationMocks).forEach((mock) => mock.mockReset());
    queryMocks.fetchQuery.mockReset();
    accountMocks.patchAccountProfile.mockReset();
    window.sessionStorage.clear();
    authMocks.verifyOtp.mockResolvedValue({ data: { session, user: session.user }, error: null });
    queryMocks.fetchQuery.mockResolvedValue(profile);
  });

  it('waits for a click before using the one-time token', async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem('popbox:pending-signup', JSON.stringify({ email: 'new@example.com', next: '/account/orders', createdAt: Date.now() }));
    render(<AuthConfirmClient params={linkParams()} />);

    expect(screen.getByRole('heading', { name: 'Confirm Your Email' })).toBeVisible();
    expect(authMocks.verifyOtp).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Confirm Email' }));

    await waitFor(() => expect(navigationMocks.replace).toHaveBeenCalledWith('/account/orders'));
    expect(authMocks.verifyOtp).toHaveBeenCalledWith({ token_hash: 'token-hash', type: 'email' });
    expect(queryMocks.fetchQuery).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem('popbox:pending-signup')).toBeNull();
  });

  it.each(['recovery', 'invite'] as const)('sends a %s link to the password form', async (type) => {
    const user = userEvent.setup();
    render(<AuthConfirmClient params={linkParams({ type, next: '/account' })} />);

    await user.click(screen.getByRole('button', { name: type === 'recovery' ? 'Continue' : 'Accept Invitation' }));

    await waitFor(() => expect(navigationMocks.replace).toHaveBeenCalledWith('/account/reset-password'));
    expect(authMocks.verifyOtp).toHaveBeenCalledWith({ token_hash: 'token-hash', type });
    expect(window.sessionStorage.getItem('popbox:password-recovery')).toBe('1');
    expect(queryMocks.fetchQuery).not.toHaveBeenCalled();
  });

  it('shows a safe error and a new-link action for an expired reset link', async () => {
    const user = userEvent.setup();
    authMocks.verifyOtp.mockResolvedValue({
      data: { session: null, user: null },
      error: { message: 'raw token has expired detail' },
    });
    render(<AuthConfirmClient params={linkParams({ type: 'recovery' })} />);

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This link is invalid or expired.');
    expect(screen.queryByText('raw token has expired detail')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request a New Link' })).toHaveAttribute('href', '/account/forgot-password');
    expect(navigationMocks.replace).not.toHaveBeenCalled();
  });

  it('keeps the button when the sign-in service could not be reached, because the link still works', async () => {
    const user = userEvent.setup();
    authMocks.verifyOtp.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 },
    });
    render(<AuthConfirmClient params={linkParams()} />);

    await user.click(screen.getByRole('button', { name: 'Confirm Email' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Your link may still work, so please try again.');
    expect(screen.queryByText('This link is invalid or expired.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirm Email' }));
    await waitFor(() => expect(navigationMocks.replace).toHaveBeenCalledWith('/account/orders'));
  });

  it('retries only the account step after the link was used, because the link works once', async () => {
    const user = userEvent.setup();
    queryMocks.fetchQuery.mockRejectedValueOnce(new Error('Network Error'));
    render(<AuthConfirmClient params={linkParams()} />);

    await user.click(screen.getByRole('button', { name: 'Confirm Email' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('We could not open your account right now. Please try again.');

    await user.click(screen.getByRole('button', { name: 'Confirm Email' }));
    await waitFor(() => expect(navigationMocks.replace).toHaveBeenCalledWith('/account/orders'));
    expect(authMocks.verifyOtp).toHaveBeenCalledOnce();
  });

  it('asks the customer to wait after too many attempts, and keeps the button', async () => {
    const user = userEvent.setup();
    authMocks.verifyOtp.mockResolvedValue({
      data: { session: null, user: null },
      error: { code: 'over_request_rate_limit', message: 'Request rate limit reached', status: 429 },
    });
    render(<AuthConfirmClient params={linkParams()} />);

    await user.click(screen.getByRole('button', { name: 'Confirm Email' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts. Please wait a moment and try again.');
    expect(screen.getByRole('button', { name: 'Confirm Email' })).toBeEnabled();
  });

  it('asks for the second link when a secure email change is half confirmed', async () => {
    const user = userEvent.setup();
    authMocks.verifyOtp.mockResolvedValue({ data: { session: null, user: null }, error: null });
    render(<AuthConfirmClient params={linkParams({ type: 'email_change' })} />);

    await user.click(screen.getByRole('button', { name: 'Confirm Email Change' }));

    expect(await screen.findByRole('heading', { name: 'Almost Done' })).toBeVisible();
    expect(navigationMocks.replace).not.toHaveBeenCalled();
  });

  it.each([
    'CUSTOMER_ACCOUNT_REQUIRED',
    'EMAIL_NOT_VERIFIED',
    'ACCOUNT_OWNERSHIP_CONFLICT',
  ])('signs back out when the account is refused with %s', async (code) => {
    const user = userEvent.setup();
    queryMocks.fetchQuery.mockRejectedValue(new AxiosError('Forbidden', '403', undefined, undefined, {
      data: { code: 403, success: false, message: 'Forbidden', errors: { code } },
      status: 403,
      statusText: 'Forbidden',
      headers: {},
      config: { headers: new AxiosHeaders() },
    }));
    render(<AuthConfirmClient params={linkParams()} />);

    await user.click(screen.getByRole('button', { name: 'Confirm Email' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This sign-in is not available for customer accounts.');
    expect(authMocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(navigationMocks.replace).not.toHaveBeenCalled();
  });

  it('rejects a malformed link without calling Supabase', () => {
    render(<AuthConfirmClient params={null} />);

    expect(screen.getByRole('alert')).toHaveTextContent('This link is invalid or expired.');
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/account/sign-in');
    expect(authMocks.verifyOtp).not.toHaveBeenCalled();
  });
});
