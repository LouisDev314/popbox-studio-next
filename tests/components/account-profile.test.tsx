import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProfileForm } from '@/components/account/profile-form';
import type { IAccountProfile } from '@/interfaces/account';

const mocks = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));
vi.mock('@/components/auth/customer-auth-provider', () => ({
  useCustomerAuth: () => ({ providers: ['email'] }),
}));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { resetPasswordForEmail: mocks.resetPasswordForEmail } }),
}));

const profile: IAccountProfile = {
  account: { id: 'fixture', email: 'customer@example.com', emailVerified: true, createdAt: '' },
  profile: { firstName: 'Sam', lastName: null, phone: null, createdAt: '', updatedAt: '' },
};

describe('account password reset email', () => {
  it.each(['provider refusal', 'transport failure'])('reports %s and allows a successful retry', async (failure) => {
    mocks.toastSuccess.mockClear();
    mocks.toastError.mockClear();
    const error = new Error('fixture provider details');
    if (failure === 'provider refusal') {
      mocks.resetPasswordForEmail.mockResolvedValueOnce({ error });
    } else {
      mocks.resetPasswordForEmail.mockRejectedValueOnce(error);
    }
    mocks.resetPasswordForEmail.mockResolvedValueOnce({ error: null });
    render(<ProfileForm initialProfile={profile} />);

    const button = screen.getByRole('button', { name: 'Change Password' });
    fireEvent.click(button);

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(
      'We could not send a password reset link. Please try again.',
    ));
    expect(button).toBeEnabled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();

    fireEvent.click(button);

    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('Check your email for a password reset link.'));
    expect(button).toBeEnabled();
    expect(mocks.resetPasswordForEmail).toHaveBeenLastCalledWith('customer@example.com', {
      redirectTo: `${window.location.origin}/auth/callback?next=%2Faccount%2Freset-password`,
    });
  });
});
