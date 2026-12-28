import { act, fireEvent, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCustomerAuth } from '@/components/auth/customer-auth-provider';
import { CartCheckoutPanel } from '@/components/cart/cart-checkout-panel';
import { useCartStore } from '@/hooks/use-cart';
import { CHECKOUT_DETAILS_STORAGE_KEY } from '@/utils/checkout';
import { createCartItem } from '../fixtures';
import { server } from '../msw/server';
import { renderWithProviders, resetStores } from '../test-utils';

vi.mock('@/components/auth/customer-auth-provider', () => ({ useCustomerAuth: vi.fn() }));

type TAuth = ReturnType<typeof useCustomerAuth>;

const GUEST = { email: null, profile: null, status: 'signedOut', user: null } as unknown as TAuth;
const RESOLVING = { ...GUEST, status: 'resolving' } as TAuth;

function customer(id: string): TAuth {
  return {
    email: `${id}@example.com`,
    profile: { firstName: id, lastName: 'Account', phone: null },
    status: 'customer',
    user: { id },
  } as unknown as TAuth;
}

function openCart(auth: TAuth) {
  vi.mocked(useCustomerAuth).mockReturnValue(auth);
  return renderWithProviders(<CartCheckoutPanel />);
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('saved checkout details', () => {
  beforeEach(() => {
    resetStores();
    server.use(http.post(/\/api\/v1\/checkout\/quote$/, () => HttpResponse.error()));
    act(() => useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] }));
  });

  afterEach(() => window.sessionStorage.clear());

  it('brings back a half-finished guest form after a reload, note included', () => {
    const page = openCart(GUEST);
    type('Email', 'guest@example.com');
    type('City', 'Calgary');
    type('Province', 'AB');
    type('Order Note (optional)', 'Leave at the door');
    page.unmount();

    openCart(GUEST);
    expect(screen.getByLabelText('Email')).toHaveValue('guest@example.com');
    expect(screen.getByLabelText('City')).toHaveValue('Calgary');
    expect(screen.getByLabelText('Province')).toHaveValue('AB');
    expect(screen.getByLabelText('Order Note (optional)')).toHaveValue('Leave at the door');
    expect(screen.getByLabelText('Street address')).toHaveValue('');
    expect(screen.queryByText('Street address is required.')).not.toBeInTheDocument();
  });

  it('keeps what a shopper typed before their sign-in was known', () => {
    const first = openCart(GUEST);
    type('City', 'Calgary');
    type('Postal code', 'T2P 1J9');
    first.unmount();

    const page = openCart(RESOLVING);
    type('City', 'Edmonton');
    vi.mocked(useCustomerAuth).mockReturnValue(GUEST);
    page.rerender(<CartCheckoutPanel />);

    expect(screen.getByLabelText('City')).toHaveValue('Edmonton');
    expect(screen.getByLabelText('Postal code')).toHaveValue('T2P 1J9');
  });

  it('keeps a guest’s address when they sign in, with the account’s email', () => {
    const page = openCart(GUEST);
    type('Email', 'guest@example.com');
    type('Street address', '123 Maple Street');
    page.unmount();

    openCart(customer('ada'));
    expect(screen.getByLabelText('Street address')).toHaveValue('123 Maple Street');
    expect(screen.getByLabelText('Email')).toHaveValue('ada@example.com');
    expect(screen.getByLabelText('Full name')).toHaveValue('ada Account');
  });

  it.each([
    { next: 'a guest', auth: GUEST },
    { next: 'another account', auth: customer('grace') },
  ])('never shows a customer’s details to $next', ({ auth }) => {
    const page = openCart(customer('ada'));
    type('Street address', '123 Maple Street');
    page.unmount();

    openCart(auth);
    expect(screen.getByLabelText('Street address')).toHaveValue('');
    expect(screen.getByLabelText('Full name')).not.toHaveValue('ada Account');
  });

  it('still treats the details as the customer’s when they sign out with the form open', () => {
    const page = openCart(customer('ada'));
    type('Street address', '123 Maple Street');
    vi.mocked(useCustomerAuth).mockReturnValue(GUEST);
    page.rerender(<CartCheckoutPanel />);
    type('City', 'Calgary');
    page.unmount();

    openCart(GUEST);
    expect(screen.getByLabelText('Street address')).toHaveValue('');
    expect(screen.getByLabelText('City')).toHaveValue('');
  });

  it.each(['not json', '{"email":1}', 'null'])('starts empty when the saved copy is unreadable: %s', (saved) => {
    window.sessionStorage.setItem(CHECKOUT_DETAILS_STORAGE_KEY, saved);
    openCart(GUEST);
    expect(screen.getByLabelText('Email')).toHaveValue('');
  });
});
