import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackInStockAlert } from '@/components/product/back-in-stock-alert';
import { ConfirmEmailAlert, UnsubscribeEmailAlerts } from '@/components/storefront/email-alert-link';
import { EmailSignupForm } from '@/components/storefront/email-signup-form';
import { FooterEmailSignup } from '@/components/storefront/footer-email-signup';
import { server } from '../msw/server';
import { renderWithProviders } from '../test-utils';

const navigation = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => navigation.pathname }));

const PRODUCT_ID = '11111111-1111-4111-8111-111111111111';

function success(data: unknown = null) {
  return HttpResponse.json({ code: 200, success: true, message: 'OK', data });
}

function failure(status: number, message: string, code: string) {
  return HttpResponse.json({ code: status, success: false, message, errors: { code } }, { status });
}

/** Answers the endpoint and keeps what was sent to it. */
function listen(path: string, respond: () => Response) {
  const requests: Array<{ body: unknown; token: string | null }> = [];
  server.use(http.post(path, async ({ request }) => {
    const text = await request.text();
    requests.push({ body: text ? JSON.parse(text) : null, token: new URL(request.url).searchParams.get('token') });
    return respond();
  }));
  return requests;
}

describe('email sign-up form', () => {
  const form = (
    <EmailSignupForm label="Email for new kuji alerts" submitLabel="Sign up" target={{ topic: 'new_kuji', source: 'home' }} />
  );

  it('asks for an email address before sending anything', async () => {
    const requests = listen('/api/v1/email-alerts', () => success());
    renderWithProviders(form);

    await userEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(await screen.findByText('Email is required.')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Email for new kuji alerts'), 'fan@');
    await userEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email for new kuji alerts')).toHaveAccessibleDescription('Enter a valid email address.');
    expect(requests).toHaveLength(0);
  });

  it('sends the address once and says to confirm it by email', async () => {
    const requests = listen('/api/v1/email-alerts', () => success());
    renderWithProviders(form);

    await userEvent.type(screen.getByLabelText('Email for new kuji alerts'), ' fan@example.com ');
    await userEvent.click(screen.getByRole('button', { name: 'Sign up' }));

    const message = await screen.findByRole('status');
    expect(message).toHaveTextContent('Check your inbox. Open the link we sent to fan@example.com to confirm.');
    expect(message).toHaveFocus();
    expect(requests.map(({ body }) => body)).toEqual([{ topic: 'new_kuji', source: 'home', email: 'fan@example.com' }]);
  });

  it('keeps the address and explains when sign-up fails', async () => {
    listen('/api/v1/email-alerts', () => failure(503, 'Email alerts are not available right now', 'EMAIL_ALERTS_UNAVAILABLE'));
    renderWithProviders(form);

    await userEvent.type(screen.getByLabelText('Email for new kuji alerts'), 'fan@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Sign up' }));

    expect(await screen.findByText('Email alerts are not available right now')).toBeInTheDocument();
    expect(screen.getByLabelText('Email for new kuji alerts')).toHaveValue('fan@example.com');
    expect(screen.getByRole('button', { name: 'Sign up' })).toBeEnabled();
  });

  it('asks for an alert about the sold-out product', async () => {
    const requests = listen('/api/v1/email-alerts', () => success());
    renderWithProviders(<BackInStockAlert productId={PRODUCT_ID} />);

    await userEvent.type(screen.getByLabelText('Email for the back-in-stock alert'), 'fan@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Email me' }));

    await screen.findByRole('status');
    expect(requests.map(({ body }) => body)).toEqual([{ topic: 'back_in_stock', productId: PRODUCT_ID, email: 'fan@example.com' }]);
  });
});

describe('footer email sign-up', () => {
  beforeEach(() => {
    navigation.pathname = '/';
  });

  it.each(['/', '/products', '/collections/subscribe'])('shows on %s', (pathname) => {
    navigation.pathname = pathname;
    renderWithProviders(<FooterEmailSignup />);

    expect(screen.getByRole('heading', { name: 'New kuji, by email' })).toBeInTheDocument();
  });

  it.each(['/cart', '/checkout/success', '/subscribe', '/subscribe/confirm'])('stays out of the way on %s', (pathname) => {
    navigation.pathname = pathname;
    renderWithProviders(<FooterEmailSignup />);

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});

describe('links in alert emails', () => {
  it('confirms only when the button is pressed, because email scanners open links', async () => {
    const requests = listen('/api/v1/email-alerts/confirm', () => success({ topic: 'new_kuji', product: null }));
    renderWithProviders(<ConfirmEmailAlert token="signed" />);
    expect(requests).toHaveLength(0);

    await userEvent.click(screen.getByRole('button', { name: 'Confirm my email' }));

    expect(await screen.findByRole('heading', { name: 'You’re all set' })).toBeInTheDocument();
    expect(requests.map(({ body }) => body)).toEqual([{ token: 'signed' }]);
    expect(screen.getByRole('link', { name: 'Shop Ichiban Kuji' })).toHaveAttribute('href', '/products?type=kuji');
  });

  it('names the product someone is waiting for', async () => {
    listen('/api/v1/email-alerts/confirm', () => success({ topic: 'back_in_stock', product: { name: 'Miku Plush', slug: 'miku-plush' } }));
    renderWithProviders(<ConfirmEmailAlert token="signed" />);

    await userEvent.click(screen.getByRole('button', { name: 'Confirm my email' }));

    expect(await screen.findByText('We’ll email you once, when Miku Plush is back in stock.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the product' })).toHaveAttribute('href', '/products/miku-plush');
  });

  it('offers a way forward when a link is broken or no longer valid', async () => {
    const { unmount } = renderWithProviders(<ConfirmEmailAlert token="" />);
    expect(screen.getByRole('link', { name: 'Sign up again' })).toHaveAttribute('href', '/subscribe');
    unmount();

    listen('/api/v1/email-alerts/unsubscribe', () => failure(400, 'This link is no longer valid', 'EMAIL_ALERT_LINK_INVALID'));
    renderWithProviders(<UnsubscribeEmailAlerts token="old" />);
    await userEvent.click(screen.getByRole('button', { name: 'Unsubscribe' }));

    expect(await screen.findByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/contact');
  });

  it('unsubscribes, and lets someone try again after an outage', async () => {
    let isDown = true;
    const requests = listen('/api/v1/email-alerts/unsubscribe', () => (isDown ? HttpResponse.json(null, { status: 500 }) : success()));
    renderWithProviders(<UnsubscribeEmailAlerts token="signed" />);

    await userEvent.click(screen.getByRole('button', { name: 'Unsubscribe' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());

    isDown = false;
    await userEvent.click(screen.getByRole('button', { name: 'Unsubscribe' }));

    expect(await screen.findByRole('heading', { name: 'You’re unsubscribed' })).toBeInTheDocument();
    expect(requests.map(({ token }) => token)).toEqual(['signed', 'signed']);
  });
});
