import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProfileForm } from '@/components/account/profile-form';
import type { IAccountProfile } from '@/interfaces/account';

const mocks = vi.hoisted(() => ({
  patchAccountProfile: vi.fn(),
  refresh: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));
vi.mock('@/components/auth/customer-auth-provider', () => ({
  useCustomerAuth: () => ({ providers: ['email'], refresh: mocks.refresh }),
}));
vi.mock('@/configs/api/mutation-config', () => ({
  default: { patchAccountProfile: mocks.patchAccountProfile },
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

describe('account profile phone', () => {
  const withPhone = (phone: string | null): IAccountProfile => ({
    ...profile,
    profile: { ...profile.profile, phone },
  });

  it('formats a Canadian phone on blur and saves it in E.164 form', async () => {
    mocks.patchAccountProfile.mockReset();
    mocks.patchAccountProfile.mockResolvedValueOnce({ data: { data: withPhone('+16045550100') } });
    render(<ProfileForm initialProfile={profile} />);

    const phoneInput = screen.getByLabelText('Phone');
    fireEvent.change(phoneInput, { target: { value: '+1 604 555 0100' } });
    fireEvent.blur(phoneInput);

    expect(phoneInput).toHaveValue('(604) 555-0100');
    expect(screen.queryByText('Enter a valid Canadian phone number.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(mocks.patchAccountProfile).toHaveBeenCalledWith({ phone: '+16045550100' }));
  });

  it('flags a non-Canadian phone after blur and does not save it', async () => {
    mocks.patchAccountProfile.mockReset();
    render(<ProfileForm initialProfile={profile} />);

    const phoneInput = screen.getByLabelText('Phone');
    fireEvent.change(phoneInput, { target: { value: '212 555 0100' } });
    expect(screen.queryByText('Enter a valid Canadian phone number.')).not.toBeInTheDocument();
    fireEvent.blur(phoneInput);

    expect(screen.getByText('Enter a valid Canadian phone number.')).toBeInTheDocument();
    expect(phoneInput).toHaveAttribute('aria-invalid', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.patchAccountProfile).not.toHaveBeenCalled();
  });

  it('allows clearing the phone', async () => {
    mocks.patchAccountProfile.mockReset();
    mocks.patchAccountProfile.mockResolvedValueOnce({ data: { data: withPhone(null) } });
    render(<ProfileForm initialProfile={withPhone('+17805550100')} />);

    const phoneInput = screen.getByLabelText('Phone');
    fireEvent.change(phoneInput, { target: { value: '' } });
    fireEvent.blur(phoneInput);
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(mocks.patchAccountProfile).toHaveBeenCalledWith({ phone: null }));
  });

  it('shows a saved legacy-format phone formatted without marking the form dirty', () => {
    render(<ProfileForm initialProfile={withPhone('+1 780 555 0100')} />);

    expect(screen.getByLabelText('Phone')).toHaveValue('(780) 555-0100');
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
  });

  it('flags a previously saved non-Canadian phone immediately', () => {
    render(<ProfileForm initialProfile={withPhone('+1 212 555 0100')} />);

    expect(screen.getByLabelText('Phone')).toHaveValue('+1 212 555 0100');
    expect(screen.getByText('Enter a valid Canadian phone number.')).toBeInTheDocument();
  });
});
