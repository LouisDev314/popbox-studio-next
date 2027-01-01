import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CheckoutSuccessPage from '@/app/(store)/checkout/success/page';
import type { IOrderDetail } from '@/interfaces/order';
import { getPublicCheckoutSuccess } from '@/lib/api/public-storefront';
import { createApiError } from '../api-error';

vi.mock('@/lib/api/public-storefront', () => ({
  getPublicCheckoutSuccess: vi.fn(),
  isPublicApiNotFoundError: (error: { response?: { status: number } }) => error.response?.status === 404,
}));

vi.mock('@/app/(store)/checkout/success/checkout-success-effects', () => ({
  CheckoutSuccessChromeReady: () => null,
  CheckoutSuccessEffects: (props: { children: React.ReactNode }) => props.children,
  CheckoutSuccessFinalizing: (props: { message: string }) => <div>{props.message}</div>,
  OrderAccessLink: (props: { children: React.ReactNode; href: string }) => <a href={props.href}>{props.children}</a>,
}));

function createOrder(overrides: Partial<IOrderDetail> = {}): IOrderDetail {
  return {
    attention: null,
    billingAddress: null,
    cancelledAt: null,
    currency: 'CAD',
    customer: {
      email: 'customer@example.com',
      firstName: 'Pop',
      id: 'customer-1',
      lastName: 'Box',
      phone: null,
    },
    id: 'order-1',
    items: [{
      id: 'item-1',
      imageAltText: null,
      imageUrl: null,
      lineTotalCents: 4999,
      metadata: null,
      productId: 'product-1',
      productName: 'Ichiban Figure',
      productType: 'standard',
      quantity: 1,
      unitPriceCents: 4999,
    }],
    paidAt: '2026-01-01T00:00:00.000Z',
    placedAt: '2026-01-01T00:00:00.000Z',
    publicId: 'pbs-ORDER',
    refundedAt: null,
    shipment: null,
    shippingAddress: {
      city: 'Toronto',
      countryCode: 'CA',
      fullName: 'Pop Box',
      line1: '123 Queen St',
      line2: '',
      postalCode: 'M5H 2N2',
      province: 'ON',
    },
    shippingCents: 0,
    status: 'paid',
    subtotalCents: 4999,
    discountCents: 0,
    taxCents: 0,
    tickets: [],
    totalCents: 4999,
    ...overrides,
  };
}

function createTicket(): IOrderDetail['tickets'][number] {
  return {
    id: 'ticket-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    kujiProduct: {
      id: 'kuji-1',
      imageAltText: null,
      imageUrl: null,
      name: 'Kuji Collection',
      slug: 'kuji-collection',
    },
    prize: null,
    revealedAt: null,
    ticketNumber: '1',
    voidedAt: null,
    voidReason: null,
  };
}

async function renderPage(searchParams: Record<string, string | string[] | undefined> = { session_id: 'cs_test_123' }) {
  return render(await CheckoutSuccessPage({
    searchParams: Promise.resolve(searchParams),
  }));
}

describe('CheckoutSuccessPage', () => {
  beforeEach(() => {
    vi.mocked(getPublicCheckoutSuccess).mockReset();
  });

  it('renders a standard order confirmation', async () => {
    vi.mocked(getPublicCheckoutSuccess).mockResolvedValue({
      pending: false,
      needsAttention: false,
      publicId: 'pbs-ORDER',
      order: createOrder(),
    });

    await renderPage();

    expect(screen.getByRole('heading', { name: 'Order Confirmed!' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View Order Details' })).toHaveAttribute('href', '/orders/pbs-ORDER');
    expect(screen.getByText(/We’ll email your confirmation to customer@example\.com/)).toBeInTheDocument();
    expect(screen.getByText('Total charged')).toBeInTheDocument();
    expect(screen.getByText('$49.99')).toBeInTheDocument();
    expect(screen.getByText('Toronto, ON')).toBeInTheDocument();
    expect(screen.getByText(/shipped within 3–7 business days/)).toBeInTheDocument();
  });

  it('links to ticket reveal for Kuji orders', async () => {
    vi.mocked(getPublicCheckoutSuccess).mockResolvedValue({
      pending: false,
      needsAttention: false,
      publicId: 'pbs-ORDER',
      order: createOrder({ tickets: [createTicket()] }),
    });

    await renderPage();

    expect(screen.getByRole('link', { name: 'Reveal My Tickets!' })).toHaveAttribute('href', '/orders/pbs-ORDER/tickets');
    expect(screen.getByRole('link', { name: 'View order details' })).toHaveAttribute('href', '/orders/pbs-ORDER');
  });

  it.each([
    ['shipped', 'Your order is on its way', true],
    ['delivered', 'Thank you for your order!', true],
    ['refunded', 'This order was refunded', false],
  ] as const)('follows the order when the confirmation of a %s order is opened again', async (status, title, offersReveal) => {
    vi.mocked(getPublicCheckoutSuccess).mockResolvedValue({
      pending: false,
      needsAttention: false,
      publicId: 'pbs-ORDER',
      order: createOrder({ status, tickets: [createTicket()] }),
    });

    await renderPage();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
    expect(screen.queryByText(/We’ll email/)).not.toBeInTheDocument();
    expect(screen.queryByText(/shipped within/)).not.toBeInTheDocument();
    expect(screen.queryByText(/below/)).not.toBeInTheDocument();
    if (offersReveal) {
      expect(screen.getByRole('link', { name: 'Reveal My Tickets!' })).toBeInTheDocument();
    } else {
      expect(screen.queryByRole('link', { name: 'Reveal My Tickets!' })).not.toBeInTheDocument();
      expect(screen.queryByText('Ships to')).not.toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: /view order details/i })).toHaveAttribute('href', '/orders/pbs-ORDER');
  });

  it('renders a customer-safe paid-needs-attention confirmation', async () => {
    vi.mocked(getPublicCheckoutSuccess).mockResolvedValue({
      pending: false,
      needsAttention: true,
      publicId: 'pbs-ORDER',
      order: createOrder({ status: 'paid_needs_attention' }),
    });

    await renderPage();

    expect(screen.getByRole('heading', { name: 'Payment Received' })).toBeInTheDocument();
    expect(screen.getByText('Payment review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Contact Support' })).toHaveAttribute('href', '/contact');
  });

  it('shows a finalizing state while the paid checkout is awaiting webhook finalization', async () => {
    vi.mocked(getPublicCheckoutSuccess).mockResolvedValue({
      pending: true,
      retryable: true,
      publicId: 'pbs-ORDER',
      status: 'pending_payment',
      message: 'Your payment was received. We are preparing your order details now.',
    });

    await renderPage();

    expect(screen.getByText('Your payment was received. We are preparing your order details now.')).toBeInTheDocument();
    expect(screen.queryByText('Order Details Unavailable')).not.toBeInTheDocument();
  });

  it('points a shopper without a checkout link to their order, without calling the success endpoint', async () => {
    await renderPage({});

    expect(screen.getByRole('heading', { name: 'Looking for your order?' })).toBeInTheDocument();
    expect(screen.getByText(/open it from the link in your confirmation email/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/account/sign-in?next=%2Faccount%2Forders');
    expect(screen.getByRole('link', { name: 'Contact Support' })).toHaveAttribute('href', '/contact');
    expect(getPublicCheckoutSuccess).not.toHaveBeenCalled();
  });

  it('renders recovery rather than throwing for an invalid completed payload without an order', async () => {
    vi.mocked(getPublicCheckoutSuccess).mockResolvedValue({
      pending: false,
      needsAttention: false,
      publicId: 'pbs-ORDER',
      order: undefined,
    } as unknown as Awaited<ReturnType<typeof getPublicCheckoutSuccess>>);

    await expect(renderPage()).resolves.not.toThrow();

    expect(screen.getByText('We couldn’t confirm your checkout status yet. Please refresh this page or contact support before trying to pay again.')).toBeInTheDocument();
  });

  it('keeps trying when the success request fails', async () => {
    vi.mocked(getPublicCheckoutSuccess).mockRejectedValue(new Error('upstream unavailable'));

    await renderPage();

    expect(screen.getByText(/we’re trying again. Please don’t pay again while we check/)).toBeInTheDocument();
    expect(screen.queryByText('Order Details Unavailable')).not.toBeInTheDocument();
  });

  it('says when nothing was paid, without promising that a payment is safe', async () => {
    vi.mocked(getPublicCheckoutSuccess).mockRejectedValue(createApiError(409, 'CHECKOUT_NOT_PAID', 'Not paid'));

    await renderPage();

    expect(screen.getByRole('heading', { name: 'Payment not received' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Cart' })).toHaveAttribute('href', '/cart');
    expect(screen.queryByText(/confirmation|safe|charged twice/)).not.toBeInTheDocument();
  });

  it('renders payment recovery for an unknown checkout session', async () => {
    vi.mocked(getPublicCheckoutSuccess).mockRejectedValue(createApiError(404, null, 'Checkout session not found'));

    await renderPage();

    expect(screen.getByRole('heading', { name: 'Order Details Unavailable' })).toBeInTheDocument();
  });

  it('does not call performance.measure while rendering recovery', async () => {
    const measure = vi.spyOn(performance, 'measure');
    vi.mocked(getPublicCheckoutSuccess).mockResolvedValue({
      pending: true,
      retryable: true,
      publicId: 'pbs-ORDER',
      status: 'pending_payment',
      message: 'Your payment was received. We are preparing your order details now.',
    });

    await renderPage();

    expect(measure).not.toHaveBeenCalled();
  });
});
