import { render, screen } from '@testing-library/react';
import { AxiosHeaders } from 'axios';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import GuestOrderPage from '@/app/(store)/orders/[publicId]/page';
import { GET as guestAccessGet } from '@/app/(store)/orders/[publicId]/access/route';
import OrderTicketsPage from '@/app/(store)/orders/[publicId]/tickets/page';
import {
  getPublicApiErrorStatus,
  getPublicGuestOrder,
  getPublicGuestTickets,
} from '@/lib/api/public-storefront';
import { serverApiClient } from '@/lib/api/server-client';

const authMock = vi.hoisted(() => ({ status: 'signedOut' as string }));

vi.mock('@/components/auth/customer-auth-provider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/auth/customer-auth-provider')>();

  return {
    ...actual,
    useCustomerAuth: () => ({ status: authMock.status }),
  };
});

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    toString: (): string => '',
  })),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
}));

vi.mock('@/lib/api/public-storefront', () => ({
  getPublicApiErrorStatus: vi.fn(),
  getPublicGuestOrder: vi.fn(),
  getPublicGuestTickets: vi.fn(),
}));

vi.mock('@/lib/api/server-client', () => ({ serverApiClient: { get: vi.fn() } }));

describe('guest order pages', () => {
  beforeEach(() => {
    vi.mocked(serverApiClient.get).mockReset();
    vi.mocked(getPublicApiErrorStatus).mockReset();
    vi.mocked(getPublicGuestOrder).mockReset();
    vi.mocked(getPublicGuestTickets).mockReset();
    authMock.status = 'signedOut';
  });

  it('forwards the single session cookie from the Axios fetch adapter', async () => {
    const sessionCookie = 'guest_order_session=fixture; Expires=Wed, 09 Jun 2032 10:18:14 GMT; Path=/; HttpOnly';
    vi.mocked(serverApiClient.get).mockResolvedValue({
      status: 302,
      headers: new AxiosHeaders({ 'set-cookie': sessionCookie }),
    });

    const response = await guestAccessGet(
      new NextRequest('http://localhost:3001/orders/pbs-ORDER?token=fixture-token'),
      { params: Promise.resolve({ publicId: 'pbs-ORDER' }) },
    );

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3001/orders/pbs-ORDER');
    expect(response.headers.getSetCookie()).toEqual([sessionCookie]);
  });

  it('keeps separate guest cookies and redirects to the storefront after an upstream redirect', async () => {
    const setCookies = [
      'guest_access=fixture; HttpOnly; Path=/orders; Expires=Wed, 09 Jun 2032 10:18:14 GMT',
      'guest_tickets=fixture; HttpOnly; Path=/orders',
    ];
    vi.mocked(serverApiClient.get).mockResolvedValue({
      status: 302,
      headers: {
        'set-cookie': setCookies,
        location: 'https://example.com/upstream',
      },
    });

    const response = await guestAccessGet(
      new NextRequest('http://localhost:3001/orders/pbs-ORDER/access?next=tickets&token=fixture-token', {
        headers: { Cookie: 'guest_access=previous' },
      }),
      { params: Promise.resolve({ publicId: 'pbs-ORDER' }) },
    );

    expect(serverApiClient.get).toHaveBeenCalledWith(
      '/api/v1/orders/pbs-ORDER/access',
      expect.objectContaining({
        params: { token: 'fixture-token' },
        adapter: 'fetch',
        fetchOptions: { redirect: 'manual' },
        headers: { Cookie: 'guest_access=previous' },
      }),
    );
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3001/orders/pbs-ORDER/tickets');
    expect(response.headers.getSetCookie()).toEqual(setCookies);
  });

  it.each([
    ['/tickets?token=fixture-token', '/tickets'],
    ['/tickets?token=fixture-token&next=order', '/tickets'],
    ['?token=fixture-token&next=tickets', ''],
  ])('keeps the destination of a rewritten guest URL ending in %s', async (suffix, destination) => {
    vi.mocked(serverApiClient.get).mockResolvedValue({ status: 200, headers: {} });

    const orderUrl = 'http://localhost:3001/orders/pbs-ORDER';
    const response = await guestAccessGet(new NextRequest(`${orderUrl}${suffix}`), {
      params: Promise.resolve({ publicId: 'pbs-ORDER' }),
    });

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`${orderUrl}${destination}`);
  });

  it('redirects failed guest token handoffs to a clean url without leaking the token', async () => {
    vi.mocked(serverApiClient.get).mockRejectedValue(new Error('upstream unavailable'));

    const response = await guestAccessGet(
      new NextRequest('http://localhost:3001/orders/pbs-ORDER/access?next=order&token=secret-token'),
      {
        params: Promise.resolve({ publicId: 'pbs-ORDER' }),
      },
    );

    const location = response.headers.get('location');

    expect(location).toBe('http://localhost:3001/orders/pbs-ORDER?handoff=failed');
    expect(location).not.toContain('secret-token');
    expect(location).not.toContain('token=');
  });

  it('shows failed guest access guidance without a tokenized retry link', async () => {
    render(await GuestOrderPage({
      params: Promise.resolve({ publicId: 'pbs-ORDER' }),
      searchParams: Promise.resolve({
        handoff: 'failed',
      }),
    }));

    expect(screen.getByText('Access Link Unavailable')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Contact Support' })).toHaveAttribute('href', '/contact');
    expect(screen.queryByRole('link', { name: 'Try Again' })).not.toBeInTheDocument();
    expect(getPublicGuestOrder).not.toHaveBeenCalled();
  });

  it('keeps 404 guest order failures in the not found state', async () => {
    vi.mocked(getPublicGuestOrder).mockRejectedValue(new Error('not found'));
    vi.mocked(getPublicApiErrorStatus).mockReturnValue(404);

    render(await GuestOrderPage({
      params: Promise.resolve({ publicId: 'pbs-ORDER' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getByRole('heading', { name: 'We couldn’t open this order' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/account/sign-in?next=%2Faccount%2Forders');
    expect(screen.getByRole('link', { name: 'Contact Support' })).toHaveAttribute('href', '/contact');
    expect(screen.queryByText('Order Unavailable')).not.toBeInTheDocument();
  });

  it('shows the not found state when the browser has no order session (401)', async () => {
    vi.mocked(getPublicGuestOrder).mockRejectedValue(new Error('unauthorized'));
    vi.mocked(getPublicApiErrorStatus).mockReturnValue(401);

    render(await GuestOrderPage({
      params: Promise.resolve({ publicId: 'pbs-ORDER' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getByRole('heading', { name: 'We couldn’t open this order' })).toBeInTheDocument();
    expect(screen.queryByText('Order Unavailable')).not.toBeInTheDocument();
  });

  it('shows a retry state when the guest order request fails transiently', async () => {
    vi.mocked(getPublicGuestOrder).mockRejectedValue(new Error('upstream failure'));
    vi.mocked(getPublicApiErrorStatus).mockReturnValue(503);

    render(await GuestOrderPage({
      params: Promise.resolve({ publicId: 'pbs-ORDER' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getByText('Order Unavailable')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Try Again' })).toHaveAttribute('href', '/orders/pbs-ORDER');
  });

  it('shows FAQ and shipping links on the guest order detail page', async () => {
    vi.mocked(getPublicGuestOrder).mockResolvedValue({
      attention: {
        reasonCode: 'admin_only_attention',
        message: 'Backend attention text must stay admin-only.',
        actionHint: 'Do not show this to customers.',
        createdAt: '2026-01-01T00:30:00.000Z',
      },
      billingAddress: null,
      cancelledAt: null,
      customer: {
        email: 'popbox@example.com',
        firstName: 'Pop',
        id: 'customer-1',
        lastName: 'Box',
        phone: null,
      },
      customerNote: 'Customer note should stay admin-only.',
      currency: 'CAD',
      id: 'order-1',
      items: [
        {
          id: 'item-1',
          imageUrl: 'https://example.com/item.jpg',
          imageAltText: 'Ichiban Figure image',
          lineTotalCents: 4999,
          productName: 'Ichiban Figure',
          productId: 'product-1',
          productType: 'standard',
          quantity: 1,
          unitPriceCents: 4999,
          metadata: null,
        },
      ],
      paidAt: null,
      placedAt: '2026-01-01T00:00:00.000Z',
      publicId: 'pbs-ORDER',
      refundedAt: null,
      shipment: null,
      shippingAddress: {
        city: 'Toronto',
        fullName: 'Pop Box',
        line1: '123 Queen St',
        line2: '',
        postalCode: 'M5H 2N2',
        province: 'ON',
      },
      shippingCents: 0,
      status: 'paid',
      subtotalCents: 4999,
      discountCents: 500,
      taxCents: 650,
      tickets: [],
      totalCents: 5149,
    });

    render(await GuestOrderPage({
      params: Promise.resolve({ publicId: 'pbs-ORDER' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getByRole('link', { name: 'View FAQ' })).toHaveAttribute('href', '/faq');
    expect(screen.getByRole('link', { name: 'Shipping & Returns' })).toHaveAttribute('href', '/legal/shipping-returns');
    expect(screen.getByRole('img', {
      name: 'Ichiban Figure image',
    })).toHaveAttribute('src', expect.stringContaining('item.jpg'));
    expect(screen.getByText('Taxes')).toBeInTheDocument();
    expect(screen.getByText('$6.50')).toBeInTheDocument();
    expect(screen.getByText('Discount').parentElement).toHaveTextContent('-$5.00');
    expect(screen.getByText(/^Your order will be shipped within 3–7 business days/)).not.toHaveTextContent('**');
    expect(screen.queryByText('Backend attention text must stay admin-only.')).not.toBeInTheDocument();
    expect(screen.queryByText('Do not show this to customers.')).not.toBeInTheDocument();
    expect(screen.queryByText('admin_only_attention')).not.toBeInTheDocument();
    expect(screen.queryByText('Customer note should stay admin-only.')).not.toBeInTheDocument();
  });

  it('tells the customer a delivered order has arrived and when', async () => {
    vi.mocked(getPublicGuestOrder).mockResolvedValue({
      attention: null,
      billingAddress: null,
      cancelledAt: null,
      customer: { email: 'popbox@example.com', firstName: 'Pop', id: 'customer-1', lastName: 'Box', phone: null },
      customerNote: null,
      currency: 'CAD',
      id: 'order-1',
      items: [],
      paidAt: '2026-01-01T00:01:00.000Z',
      placedAt: '2026-01-01T00:00:00.000Z',
      publicId: 'PBX-DLVR-0001',
      refundedAt: null,
      shipment: {
        carrierName: null,
        trackingNumber: null,
        trackingUrl: null,
        shippedAt: '2026-01-03T19:00:00.000Z',
        deliveredAt: '2026-01-03T19:00:00.000Z',
      },
      shippingAddress: { city: 'Calgary', fullName: 'Pop Box', line1: '1 Main St', line2: '', postalCode: 'T2P 1J9', province: 'AB' },
      shippingCents: 0,
      status: 'delivered',
      subtotalCents: 0,
      discountCents: 0,
      taxCents: 0,
      tickets: [],
      totalCents: 0,
    });

    render(await GuestOrderPage({
      params: Promise.resolve({ publicId: 'PBX-DLVR-0001' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getByText('Order delivered')).toBeInTheDocument();
    expect(screen.getByText(/^Your order has been delivered\. If anything is missing/)).toBeInTheDocument();
    expect(screen.queryByText(/^Your order will be processed/)).not.toBeInTheDocument();
    expect(screen.getByText('Jan 3, 2026').closest('p')).toHaveTextContent('Delivered Jan 3, 2026');
  });

  it('links shipped guest orders to the carrier tracking page, https only', async () => {
    vi.mocked(getPublicGuestOrder).mockResolvedValue({
      attention: null,
      billingAddress: null,
      cancelledAt: null,
      customer: { email: 'guest@example.com', firstName: null, id: 'c-1', lastName: null, phone: null },
      customerNote: null,
      currency: 'CAD',
      id: 'order-2',
      items: [],
      paidAt: '2026-01-01T00:01:00.000Z',
      placedAt: '2026-01-01T00:00:00.000Z',
      publicId: 'PBX-SHIP-0001',
      refundedAt: null,
      shipment: {
        carrierName: 'Canada Post',
        trackingNumber: '1234567890',
        trackingUrl: 'https://www.canadapost-postescanada.ca/track?pin=1234567890',
        shippedAt: '2026-01-03T19:00:00.000Z',
        deliveredAt: null,
      },
      shippingAddress: { city: 'Calgary', fullName: 'Pop Box', line1: '1 Main St', line2: '', postalCode: 'T2P 1J9', province: 'AB' },
      shippingCents: 0,
      status: 'shipped',
      subtotalCents: 0,
      discountCents: 0,
      taxCents: 0,
      tickets: [],
      totalCents: 0,
    });

    render(await GuestOrderPage({
      params: Promise.resolve({ publicId: 'PBX-SHIP-0001' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getByText('Canada Post')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Track package/ }))
      .toHaveAttribute('href', 'https://www.canadapost-postescanada.ca/track?pin=1234567890');
  });

  it.each([
    ['refunded', 'Order refunded', 'This order was refunded', true],
    ['cancelled', 'Order cancelled', 'This order was cancelled', true],
    ['shipped', 'Order shipped', 'Your order is on its way', false],
    ['pending_payment', 'Payment pending', 'We’re confirming your payment', false],
  ] as const)('headlines a %s order by its current status', async (status, eyebrow, title, offersContact) => {
    vi.mocked(getPublicGuestOrder).mockResolvedValue({
      attention: null,
      billingAddress: null,
      cancelledAt: null,
      customer: { email: 'popbox@example.com', firstName: 'Pop', id: 'customer-1', lastName: 'Box', phone: null },
      customerNote: null,
      currency: 'CAD',
      id: 'order-1',
      items: [],
      paidAt: null,
      placedAt: '2026-01-01T00:00:00.000Z',
      publicId: 'PBX-STAT-0001',
      refundedAt: null,
      shipment: null,
      shippingAddress: { city: 'Calgary', fullName: 'Pop Box', line1: '1 Main St', line2: '', postalCode: 'T2P 1J9', province: 'AB' },
      shippingCents: 0,
      status,
      subtotalCents: 0,
      discountCents: 0,
      taxCents: 0,
      tickets: [],
      totalCents: 0,
    });

    render(await GuestOrderPage({
      params: Promise.resolve({ publicId: 'PBX-STAT-0001' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getAllByText(eyebrow)[0]).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
    expect(screen.queryByText('Thank you for your order!')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Your order will be processed/)).not.toBeInTheDocument();
    if (offersContact) {
      expect(screen.getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/contact');
    } else {
      expect(screen.queryByRole('link', { name: 'Contact us' })).not.toBeInTheDocument();
    }
  });

  it('renders the initials fallback when a guest order item imageUrl is null', async () => {
    vi.mocked(getPublicGuestOrder).mockResolvedValue({
      attention: null,
      billingAddress: null,
      cancelledAt: null,
      customer: {
        email: 'popbox@example.com',
        firstName: 'Pop',
        id: 'customer-1',
        lastName: 'Box',
        phone: null,
      },
      currency: 'CAD',
      id: 'order-1',
      items: [
        {
          id: 'item-1',
          imageUrl: null,
          imageAltText: null,
          lineTotalCents: 14994,
          productName: 'Digimon Adventure 25th Anniversary Ver. Blind Box',
          productId: 'product-1',
          productType: 'standard',
          quantity: 6,
          unitPriceCents: 2499,
          metadata: null,
        },
      ],
      paidAt: null,
      placedAt: '2026-01-01T00:00:00.000Z',
      publicId: 'pbs-ORDER',
      refundedAt: null,
      shipment: null,
      shippingAddress: {
        city: 'Toronto',
        fullName: 'Pop Box',
        line1: '123 Queen St',
        line2: '',
        postalCode: 'M5H 2N2',
        province: 'ON',
      },
      shippingCents: 0,
      status: 'paid',
      subtotalCents: 14994,
      discountCents: 0,
      taxCents: 0,
      tickets: [],
      totalCents: 14994,
    });

    render(await GuestOrderPage({
      params: Promise.resolve({ publicId: 'pbs-ORDER' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getByRole('img', {
      name: 'Digimon Adventure 25th Anniversary Ver. Blind Box',
    })).toHaveTextContent('DA');
    expect(screen.getByText('$24.99 each')).toBeInTheDocument();
    expect(screen.getByText('Line total')).toBeInTheDocument();
  });

  it('keeps 403/404 ticket failures in the not found state', async () => {
    vi.mocked(getPublicGuestTickets).mockRejectedValue(new Error('forbidden'));
    vi.mocked(getPublicApiErrorStatus).mockReturnValue(403);

    render(await OrderTicketsPage({
      params: Promise.resolve({ publicId: 'pbs-TICKETS' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getByRole('heading', { name: 'We couldn’t find these tickets' })).toBeInTheDocument();
    expect(screen.queryByText('Tickets Unavailable')).not.toBeInTheDocument();
  });

  it('points signed-in customers to Kuji History instead of Sign in', async () => {
    authMock.status = 'customer';
    vi.mocked(getPublicGuestTickets).mockRejectedValue(new Error('unauthorized'));
    vi.mocked(getPublicApiErrorStatus).mockReturnValue(401);

    render(await OrderTicketsPage({
      params: Promise.resolve({ publicId: 'pbs-TICKETS' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getByRole('heading', { name: 'We couldn’t find these tickets' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View Kuji History' })).toHaveAttribute('href', '/account/kuji');
    expect(screen.queryByText(/sign in if you ordered/i)).not.toBeInTheDocument();
  });

  it('points signed-in customers to their orders instead of Sign in', async () => {
    authMock.status = 'customer';
    vi.mocked(getPublicGuestOrder).mockRejectedValue(new Error('not found'));
    vi.mocked(getPublicApiErrorStatus).mockReturnValue(404);

    render(await GuestOrderPage({
      params: Promise.resolve({ publicId: 'pbs-ORDER' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View your orders' })).toHaveAttribute('href', '/account/orders');
  });

  it('shows a retry state when the tickets request fails transiently', async () => {
    vi.mocked(getPublicGuestTickets).mockRejectedValue(new Error('upstream failure'));
    vi.mocked(getPublicApiErrorStatus).mockReturnValue(502);

    render(await OrderTicketsPage({
      params: Promise.resolve({ publicId: 'pbs-TICKETS' }),
      searchParams: Promise.resolve({}),
    }));

    expect(screen.getByText('Tickets Unavailable')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Try Again' })).toHaveAttribute('href', '/orders/pbs-TICKETS/tickets');
  });
});
