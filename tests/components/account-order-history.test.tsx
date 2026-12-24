/* eslint-disable @next/next/no-img-element */

import { forwardRef, type ImgHTMLAttributes, type ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountProductIdentity } from '@/components/account/account-product-identity';
import { KujiHistory } from '@/components/account/kuji-history';
import { OrderDetail } from '@/components/account/order-detail';
import { OrdersList } from '@/components/account/orders-list';
import type {
  IAccountOrderListPage,
  ICustomerOrderDetail,
  IKujiHistoryPage,
} from '@/interfaces/account';
import MutationConfigs from '@/configs/api/mutation-config';
import {
  normalizeAccountKujiResultCollection,
  normalizeAccountOrderDetail,
} from '@/lib/account-order-normalizers';

vi.mock('next/image', () => ({
  default: forwardRef<HTMLImageElement, ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean }>(
    function MockNextImage({ alt, fill: _fill, ...props }, ref) {
      return <img ref={ref} {...props} alt={alt ?? ''} />;
    },
  ),
}));

vi.mock('@/configs/api/mutation-config', () => ({
  default: {
    revealAccountTicket: vi.fn(),
    revealAllAccountTickets: vi.fn(),
  },
}));

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});

function renderWithQueryClient(children: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>);
}

const baseOrder = {
  publicId: 'PBX-ACCOUNT-1',
  status: 'paid' as const,
  createdAt: '2026-07-14T12:00:00.000Z',
  placedAt: '2026-07-14T12:00:00.000Z',
  currency: 'CAD',
  subtotalCents: 5000,
  shippingCents: 0,
  taxCents: 250,
  taxBreakdown: {
    countryCode: 'CA' as const,
    provinceCode: 'AB' as const,
    taxableAmountCents: 5000,
    gstRatePpm: 50000,
    pstRatePpm: 0,
    hstRatePpm: 0,
    qstRatePpm: 0,
    gstCents: 250,
    pstCents: 0,
    hstCents: 0,
    qstCents: 0,
    totalTaxCents: 250,
  },
  discountCents: 0,
  totalCents: 5250,
  unrevealedTicketCount: 0,
  shipment: null,
};

describe('account product navigation', () => {
  it('links active products and renders archived products as historical snapshots', () => {
    const { rerender } = render(
      <AccountProductIdentity
        name="Active Kuji"
        productSlug="active-kuji"
        isStorefrontAccessible
        imageUrl={null}
        imageAltText={null}
      />,
    );

    expect(screen.getByRole('link', { name: /Active Kuji/ })).toHaveAttribute('href', '/products/active-kuji');

    rerender(
      <AccountProductIdentity
        name="Archived Kuji"
        productSlug="archived-kuji"
        isStorefrontAccessible={false}
        imageUrl={null}
        imageAltText={null}
      />,
    );

    expect(screen.queryByRole('link', { name: /Archived Kuji/ })).not.toBeInTheDocument();
    expect(screen.getByText('Archived Kuji')).toBeInTheDocument();
  });
});

describe('account orders list', () => {
  it('uses one semantic whole-row order link without nested product anchors', () => {
    const initialPage: IAccountOrderListPage = {
      items: [{
        ...baseOrder,
        products: [
          { productId: 'p1', productName: 'Active Figure', productType: 'standard', productSlug: 'active-figure', isStorefrontAccessible: true, quantity: 1, imageUrl: null, imageAltText: null },
          { productId: 'p2', productName: 'Archived Kuji', productType: 'kuji', productSlug: 'archived-kuji', isStorefrontAccessible: false, quantity: 2, imageUrl: null, imageAltText: null },
          { productId: 'p3', productName: 'Extra Product', productType: 'standard', productSlug: 'extra-product', isStorefrontAccessible: true, quantity: 1, imageUrl: null, imageAltText: null },
        ],
      }],
      nextCursor: null,
    };
    const { container } = renderWithQueryClient(<OrdersList initialPage={initialPage} />);

    const row = screen.getByTestId('order-row-PBX-ACCOUNT-1');
    expect(row.tagName).toBe('A');
    expect(row).toHaveAttribute('href', '/account/orders/PBX-ACCOUNT-1');
    expect(row).toHaveClass('cursor-pointer', 'focus-visible:ring-2');
    expect(screen.getByText('Active Figure').closest('a')).toBe(row);
    expect(screen.getByText('Archived Kuji')).toBeInTheDocument();
    expect(screen.getByText('+1 more')).toBeInTheDocument();
    expect(container.querySelector('a a')).toBeNull();
    expect(container.querySelectorAll('a')).toHaveLength(1);

    row.focus();
    expect(row).toHaveFocus();
  });

  it('keeps every header and order value associated with the correct navigable row', () => {
    const initialPage: IAccountOrderListPage = {
      items: [
        {
          ...baseOrder,
          publicId: 'PBX-LONG-ORDER-IDENTIFIER-1001',
          totalCents: 105,
          products: [
            { productId: 'p1', productName: 'A Very Long Figure Name That Wraps Cleanly', productType: 'standard', productSlug: 'long-figure', isStorefrontAccessible: true, quantity: 1, imageUrl: null, imageAltText: 'Long figure thumbnail' },
          ],
        },
        {
          ...baseOrder,
          publicId: 'PBX-1002',
          status: 'refunded',
          totalCents: 7979,
          products: [
            { productId: 'p2', productName: 'Kuji Set', productType: 'kuji', productSlug: 'kuji-set', isStorefrontAccessible: true, quantity: 12, imageUrl: null, imageAltText: 'Kuji thumbnail' },
            { productId: 'p3', productName: 'Prize Figure', productType: 'standard', productSlug: 'prize-figure', isStorefrontAccessible: true, quantity: 2, imageUrl: null, imageAltText: 'Prize thumbnail' },
            { productId: 'p4', productName: 'Bonus Keychain', productType: 'standard', productSlug: 'bonus-keychain', isStorefrontAccessible: true, quantity: 1, imageUrl: null, imageAltText: 'Keychain thumbnail' },
          ],
        },
      ],
      nextCursor: null,
    };
    renderWithQueryClient(<OrdersList initialPage={initialPage} />);

    for (const header of ['Order', 'Products', 'Date', 'Status', 'Items', 'Total']) {
      expect(screen.getByText(header, { exact: true })).toBeInTheDocument();
    }

    const firstRow = screen.getByTestId('order-row-PBX-LONG-ORDER-IDENTIFIER-1001');
    expect(firstRow).toHaveAttribute(
      'href',
      '/account/orders/PBX-LONG-ORDER-IDENTIFIER-1001',
    );
    expect(within(firstRow).getByText('A Very Long Figure Name That Wraps Cleanly'))
      .toBeInTheDocument();
    expect(within(firstRow).getByText('$1.05')).toBeInTheDocument();
    expect(within(firstRow).getByText('1', { exact: true })).toBeInTheDocument();

    const secondRow = screen.getByTestId('order-row-PBX-1002');
    expect(within(secondRow).getByText('Kuji Set')).toBeInTheDocument();
    expect(within(secondRow).getByText('Prize Figure')).toBeInTheDocument();
    expect(within(secondRow).getByText('+1 more')).toBeInTheDocument();
    expect(within(secondRow).getByText('Refunded')).toBeInTheDocument();
    expect(within(secondRow).getByText('15', { exact: true })).toBeInTheDocument();
    expect(within(secondRow).getByText('$79.79')).toBeInTheDocument();
  });

  it('shows how many tickets are still to reveal, and nothing once they are all open', () => {
    const products: IAccountOrderListPage['items'][number]['products'] = [
      { productId: 'p1', productName: 'Kuji Set', productType: 'kuji', productSlug: 'kuji-set', isStorefrontAccessible: true, quantity: 3, imageUrl: null, imageAltText: null },
    ];
    renderWithQueryClient(<OrdersList initialPage={{
      items: [
        { ...baseOrder, publicId: 'PBX-THREE', unrevealedTicketCount: 3, products },
        { ...baseOrder, publicId: 'PBX-ONE', unrevealedTicketCount: 1, products },
        { ...baseOrder, publicId: 'PBX-NONE', unrevealedTicketCount: 0, products },
      ],
      nextCursor: null,
    }} />);

    expect(within(screen.getByTestId('order-row-PBX-THREE')).getByText('3 tickets to reveal')).toBeInTheDocument();
    expect(within(screen.getByTestId('order-row-PBX-ONE')).getByText('1 ticket to reveal')).toBeInTheDocument();
    expect(within(screen.getByTestId('order-row-PBX-NONE')).queryByText(/to reveal/)).not.toBeInTheDocument();
  });

  it('preserves the empty state', () => {
    renderWithQueryClient(<OrdersList initialPage={{ items: [], nextCursor: null }} />);
    expect(screen.getByText('No orders yet')).toBeInTheDocument();
  });
});

describe('account order detail', () => {
  it.each([
    { carrierName: null, trackingNumber: null, deliveredBy: 'Hand delivered by PopBox Studio' },
    { carrierName: 'Canada Post', trackingNumber: 'TRACK-1', deliveredBy: 'Canada Post' },
  ])('shows the delivered status, date and $deliveredBy', ({ carrierName, trackingNumber, deliveredBy }) => {
    const deliveredAt = '2026-07-16T12:00:00.000Z';
    const order: ICustomerOrderDetail = {
      ...baseOrder,
      status: 'delivered',
      shipment: { carrierName, trackingNumber, trackingUrl: null, shippedAt: deliveredAt, deliveredAt },
      includesLastOnePrize: false,
      customerNote: null,
      paidAt: '2026-07-14T12:01:00.000Z',
      cancelledAt: null,
      refundedAt: null,
      shippingAddress: { line1: '1 Main Street', city: 'Edmonton', province: 'AB', postalCode: 'T5J 0N3', countryCode: 'CA' },
      billingAddress: null,
      customer: { email: 'customer@example.com', firstName: 'Ada', lastName: 'Lovelace', phone: null },
      items: [],
    };
    renderWithQueryClient(<OrderDetail order={order} />);

    expect(screen.getByText('Delivered', { selector: '[data-slot="badge"]' })).toBeInTheDocument();
    expect(screen.getByText(/^Delivered Jul 16, 2026/)).toBeInTheDocument();
    expect(screen.getByText(deliveredBy)).toBeInTheDocument();
    expect(screen.queryByText('Carrier pending')).not.toBeInTheDocument();
  });

  it('renders mixed products prize-first without leaking unrevealed prize data', async () => {
    const user = userEvent.setup();
    const order: ICustomerOrderDetail = {
      ...baseOrder,
      includesLastOnePrize: false,
      customerNote: null,
      paidAt: '2026-07-14T12:01:00.000Z',
      cancelledAt: null,
      refundedAt: null,
      shippingAddress: { line1: '1 Main Street', city: 'Edmonton', province: 'AB', postalCode: 'T5J 0N3', countryCode: 'CA' },
      billingAddress: null,
      customer: { email: 'customer@example.com', firstName: 'Ada', lastName: 'Lovelace', phone: null },
      items: [
        {
          productId: 'standard-1', productName: 'Standard Figure', productType: 'standard', productSlug: 'standard-figure', isStorefrontAccessible: true,
          unitPriceCents: 2000, quantity: 1, lineTotalCents: 2000, imageUrl: null, imageAltText: null, kujiResults: [],
        },
        {
          productId: 'kuji-1', productName: 'Historical Kuji', productType: 'kuji', productSlug: 'historical-kuji', isStorefrontAccessible: false,
          unitPriceCents: 1500, quantity: 2, lineTotalCents: 3000, imageUrl: null, imageAltText: null,
          kujiResults: [
            { id: 'result-revealed', createdAt: baseOrder.createdAt, revealedAt: baseOrder.createdAt, voidedAt: null, voidReason: null, prize: { prizeCode: 'A', prizeTier: 'A', name: 'Hero Figure', description: 'Prize details', imageUrl: null } },
            { id: 'result-hidden', createdAt: baseOrder.createdAt, revealedAt: null, voidedAt: null, voidReason: null, prize: { prizeCode: 'S', prizeTier: 'S', name: 'Secret Prize', description: 'Secret details', imageUrl: null } },
          ],
        },
      ],
    };
    renderWithQueryClient(<OrderDetail order={order} />);

    expect(screen.getByText('Standard Figure')).toBeInTheDocument();
    expect(screen.getByText('Historical Kuji')).toBeInTheDocument();
    expect(screen.getByText('Hero Figure')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reveal ticket for Historical Kuji' })).toBeInTheDocument();
    expect(screen.queryByText('Secret Prize')).not.toBeInTheDocument();
    expect(screen.queryByText('Secret details')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Standard Figure/ })).toHaveAttribute('href', '/products/standard-figure');
    expect(screen.queryByRole('link', { name: /Historical Kuji/ })).not.toBeInTheDocument();

    const prizeButton = screen.getByRole('button', { name: /Hero Figure/ });
    prizeButton.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog')).toHaveTextContent('Prize details');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    vi.mocked(MutationConfigs.revealAccountTicket).mockResolvedValueOnce({
      data: { data: {
        id: 'result-hidden', createdAt: baseOrder.createdAt, revealedAt: baseOrder.createdAt, voidedAt: null, voidReason: null,
        prize: { prizeCode: 'S', prizeTier: 'S', name: 'Secret Prize', description: null, imageUrl: null },
      } },
    } as Awaited<ReturnType<typeof MutationConfigs.revealAccountTicket>>);
    await user.click(screen.getByRole('button', { name: 'Reveal ticket for Historical Kuji' }));

    // The answer is already in, but the prize stays hidden until the film ends.
    const film = await screen.findByTestId('kuji-reveal-video');
    await waitFor(() => expect(MutationConfigs.revealAccountTicket).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: /you won/ })).not.toBeInTheDocument();
    fireEvent.ended(film);
    expect(await screen.findByRole('heading', { name: /you won .*Secret Prize/ })).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Reveal Next' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(screen.getByRole('button', { name: /Secret Prize/ })).toHaveFocus());
    expect(MutationConfigs.revealAccountTicket).toHaveBeenLastCalledWith({ publicId: baseOrder.publicId, ticketId: 'result-hidden' });
    expect(screen.queryByRole('button', { name: /Reveal ticket/ })).not.toBeInTheDocument();
  });

  it.each([
    ['standard-only order', [
      {
        productId: 'standard-1', productName: 'Standard Figure', productType: 'standard', productSlug: 'standard-figure', isStorefrontAccessible: true,
        unitPriceCents: 5000, quantity: 1, lineTotalCents: 5000, imageUrl: null, imageAltText: null, kujiResults: [],
      },
    ]],
    ['Kuji-only order', [
      {
        productId: 'kuji-1', productName: 'Kuji Set', productType: 'kuji', productSlug: 'kuji-set', isStorefrontAccessible: true,
        unitPriceCents: 5000, quantity: 1, lineTotalCents: 5000, imageUrl: null, imageAltText: null,
        kujiResults: [{ id: 'valid-result', createdAt: baseOrder.createdAt, revealedAt: null, voidedAt: null, voidReason: null, prize: null }],
      },
    ]],
    ['mixed order', [
      {
        productId: 'standard-1', productName: 'Standard Figure', productType: 'standard', productSlug: 'standard-figure', isStorefrontAccessible: true,
        unitPriceCents: 2000, quantity: 1, lineTotalCents: 2000, imageUrl: null, imageAltText: null, kujiResults: [],
      },
      {
        productId: 'kuji-1', productName: 'Kuji Set', productType: 'kuji', productSlug: 'kuji-set', isStorefrontAccessible: true,
        unitPriceCents: 3000, quantity: 1, lineTotalCents: 3000, imageUrl: null, imageAltText: null,
        kujiResults: [{ id: 'mixed-result', createdAt: baseOrder.createdAt, revealedAt: null, voidedAt: null, voidReason: null, prize: null }],
      },
    ]],
  ] as const)('opens a %s without a runtime error', (_label, items) => {
    const order = {
      ...baseOrder,
      includesLastOnePrize: false,
      customerNote: null,
      paidAt: baseOrder.createdAt,
      cancelledAt: null,
      refundedAt: null,
      shippingAddress: { line1: '1 Main Street', city: 'Edmonton', province: 'AB', postalCode: 'T5J 0N3', countryCode: 'CA' },
      billingAddress: null,
      customer: { email: 'customer@example.com', firstName: 'Ada', lastName: 'Lovelace', phone: null },
      items,
    } as unknown as ICustomerOrderDetail;

    expect(() => renderWithQueryClient(<OrderDetail order={order} />)).not.toThrow();
    expect(screen.getByRole('heading', { name: baseOrder.publicId })).toBeInTheDocument();
  });

  it('normalizes missing, empty, malformed, and transitional Kuji result payloads safely', () => {
    const rawOrder = {
      ...baseOrder,
      items: [
        { productId: 'missing', productType: 'kuji' },
        { productId: 'empty', productType: 'kuji', kujiResults: [] },
        {
          productId: 'malformed',
          productType: 'kuji',
          kujiResults: [
            null,
            undefined,
            { id: 'safe-result', createdAt: baseOrder.createdAt, revealedAt: null, prize: { prizeCode: 'S', prizeTier: 'S', name: 'Must stay hidden' } },
          ],
        },
        { productId: 'legacy-kuji', productType: 'kuji' },
      ],
      tickets: [
        null,
        {
          id: 'legacy-result',
          ticketNumber: 'INTERNAL-TICKET-NUMBER',
          createdAt: baseOrder.createdAt,
          revealedAt: null,
          voidedAt: null,
          voidReason: null,
          product: { productId: 'legacy-kuji' },
          prize: { prizeCode: 'A', prizeTier: 'A', name: 'Legacy hidden prize' },
        },
      ],
    };

    const normalized = normalizeAccountOrderDetail(rawOrder);

    expect(normalized.items[0]?.kujiResults).toEqual([]);
    expect(normalized.items[1]?.kujiResults).toEqual([]);
    expect(normalized.items[2]?.kujiResults).toEqual([
      expect.objectContaining({ id: 'safe-result', revealedAt: null, prize: null }),
    ]);
    expect(normalized.items[3]?.kujiResults).toEqual([
      expect.objectContaining({ id: 'legacy-result', revealedAt: null, prize: null }),
    ]);
    expect(normalized.items[3]?.kujiResults[0]).not.toHaveProperty('ticketNumber');
  });

  it('normalizes final and legacy reveal-all shapes without nullable result entries', () => {
    const finalShape = normalizeAccountKujiResultCollection({
      results: [undefined, null, { id: 'final-result', createdAt: baseOrder.createdAt, revealedAt: null }],
    });
    const legacyShape = normalizeAccountKujiResultCollection({
      tickets: [undefined, { id: 'legacy-result', createdAt: baseOrder.createdAt, revealedAt: null }],
    });

    expect(finalShape.results.map((result) => result.id)).toEqual(['final-result']);
    expect(legacyShape.results.map((result) => result.id)).toEqual(['legacy-result']);
  });
});

describe('Kuji History', () => {
  it('links active products, opens the shared prize dialog, and reveals a ticket in place', async () => {
    const user = userEvent.setup();
    const initialPage: IKujiHistoryPage = {
      items: [
        {
          id: 'history-revealed', createdAt: baseOrder.createdAt, revealedAt: baseOrder.createdAt, voidedAt: null, voidReason: null,
          order: { publicId: baseOrder.publicId, placedAt: baseOrder.placedAt },
          product: { productId: 'kuji-active', name: 'Active History Kuji', slug: 'active-history-kuji', isStorefrontAccessible: true, imageUrl: null, imageAltText: null },
          prize: { prizeCode: 'B', prizeTier: 'B', name: 'History Prize', description: 'History details', imageUrl: null },
        },
        {
          id: 'history-hidden', createdAt: baseOrder.createdAt, revealedAt: null, voidedAt: null, voidReason: null,
          order: { publicId: baseOrder.publicId, placedAt: baseOrder.placedAt },
          product: { productId: 'kuji-active', name: 'Active History Kuji', slug: 'active-history-kuji', isStorefrontAccessible: true, imageUrl: null, imageAltText: null },
          prize: { prizeCode: 'S', prizeTier: 'S', name: 'Hidden History Prize', description: 'Hidden history details', imageUrl: null },
        },
      ],
      nextCursor: null,
    };
    renderWithQueryClient(<KujiHistory initialPage={initialPage} />);

    expect(screen.getByRole('link', { name: /Active History Kuji/ })).toHaveAttribute('href', '/products/active-history-kuji');
    expect(screen.getByRole('link', { name: /Order PBX-ACCOUNT-1/ }).parentElement).toHaveTextContent('2 prizes');
    expect(screen.queryByText('Hidden History Prize')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /History Prize/ }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('History details');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const getTicket = () => screen.getByRole('button', { name: 'Reveal ticket for Active History Kuji' });
    vi.mocked(MutationConfigs.revealAccountTicket).mockRejectedValueOnce(new Error('offline'));
    await user.click(getTicket());
    expect(await screen.findByRole('alert')).toHaveTextContent('This prize could not be revealed. Please try again.');
    expect(screen.queryByTestId('kuji-reveal-video')).not.toBeInTheDocument();
    await waitFor(() => expect(getTicket()).toHaveFocus());

    vi.mocked(MutationConfigs.revealAccountTicket).mockResolvedValueOnce({
      data: { data: {
        id: 'history-hidden', createdAt: baseOrder.createdAt, revealedAt: baseOrder.createdAt, voidedAt: null, voidReason: null,
        prize: { prizeCode: 'S', prizeTier: 'S', name: 'Hidden Kuji Prize', description: null, imageUrl: null },
      } },
    } as Awaited<ReturnType<typeof MutationConfigs.revealAccountTicket>>);
    await user.click(getTicket());
    await user.click(await screen.findByRole('button', { name: 'Skip' }));
    await user.click(await screen.findByRole('button', { name: 'Done' }));

    await waitFor(() => expect(screen.getByRole('button', { name: /Hidden Kuji Prize/ })).toHaveFocus());
    expect(MutationConfigs.revealAccountTicket).toHaveBeenLastCalledWith({ publicId: baseOrder.publicId, ticketId: 'history-hidden' });
    expect(screen.queryByRole('button', { name: /Reveal ticket/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('plays the film for each ticket and once for all of them', async () => {
    const user = userEvent.setup();
    const ids = ['ticket-1', 'ticket-2', 'ticket-3'];
    const toResult = (id: string, isRevealed: boolean) => ({
      id, createdAt: baseOrder.createdAt, revealedAt: isRevealed ? baseOrder.createdAt : null, voidedAt: null, voidReason: null,
      prize: isRevealed ? { prizeCode: 'B', prizeTier: 'B', name: `Prize of ${id}`, description: null, imageUrl: null } : null,
    });
    vi.mocked(MutationConfigs.revealAccountTicket).mockReset().mockImplementation(async ({ ticketId }) => (
      { data: { data: toResult(ticketId, true) } } as Awaited<ReturnType<typeof MutationConfigs.revealAccountTicket>>
    ));
    vi.mocked(MutationConfigs.revealAllAccountTickets).mockResolvedValueOnce({
      data: { data: { results: ids.map((id) => toResult(id, true)) } },
    } as Awaited<ReturnType<typeof MutationConfigs.revealAllAccountTickets>>);
    const order = {
      ...baseOrder,
      includesLastOnePrize: false, customerNote: null, paidAt: null, cancelledAt: null, refundedAt: null,
      shippingAddress: {}, billingAddress: null,
      customer: { firstName: 'Jamie', lastName: 'Lee', email: 'jamie@example.com', phone: null },
      items: [{
        productId: 'kuji', variantId: null, variantName: null, variantSku: null, productName: 'Triple Kuji', productSlug: 'triple-kuji',
        isStorefrontAccessible: true, productType: 'kuji', quantity: 3, unitPriceCents: 1000, lineTotalCents: 3000,
        imageUrl: null, imageAltText: null, kujiResults: ids.map((id) => toResult(id, false)),
      }],
    } as unknown as ICustomerOrderDetail;
    const { unmount } = renderWithQueryClient(<OrderDetail order={order} />);

    await user.click(screen.getAllByRole('button', { name: 'Reveal ticket for Triple Kuji' })[0]);
    fireEvent.ended(await screen.findByTestId('kuji-reveal-video'));
    expect(await screen.findByRole('heading', { name: /you won .*Prize of ticket-1/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reveal Next' }));
    fireEvent.ended(await screen.findByTestId('kuji-reveal-video'));
    expect(await screen.findByRole('heading', { name: /you won .*Prize of ticket-2/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to tickets' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Prize of ticket-2/ })).toHaveFocus());
    expect(MutationConfigs.revealAccountTicket).toHaveBeenCalledTimes(2);
    unmount();

    renderWithQueryClient(<OrderDetail order={order} />);
    await user.click(screen.getByRole('button', { name: 'Reveal All tickets for Triple Kuji' }));
    fireEvent.ended(await screen.findByTestId('kuji-reveal-video'));
    const summary = await screen.findByRole('dialog', { name: 'Your prizes' });
    ids.forEach((id) => expect(within(summary).getByText(`Prize of ${id}`)).toBeInTheDocument());
    await user.click(within(summary).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Prize of ticket-1/ })).toHaveFocus());
  });

  it('gives every kuji with several tickets its own Reveal All, which opens only that kuji', async () => {
    const user = userEvent.setup();
    const toItem = (id: string, orderId: string, kuji: string, isOpen = false) => ({
      id, createdAt: baseOrder.createdAt, revealedAt: isOpen ? baseOrder.createdAt : null, voidedAt: null, voidReason: null,
      order: { publicId: orderId, placedAt: baseOrder.placedAt },
      product: { productId: `${kuji}-id`, name: kuji, slug: kuji, isStorefrontAccessible: true, imageUrl: null, imageAltText: null },
      prize: isOpen ? { prizeCode: 'C', prizeTier: 'C', name: `Prize of ${id}`, description: null, imageUrl: null } : null,
    });
    const initialPage = {
      items: [
        toItem('a1', 'PBX-TWO-KUJI', 'One', true), toItem('a2', 'PBX-TWO-KUJI', 'One'), toItem('a3', 'PBX-TWO-KUJI', 'One'),
        toItem('b1', 'PBX-TWO-KUJI', 'Two'), toItem('b2', 'PBX-TWO-KUJI', 'Two'),
        toItem('c1', 'PBX-SINGLE', 'Three'),
      ],
      nextCursor: null,
    } as IKujiHistoryPage;
    renderWithQueryClient(<KujiHistory initialPage={initialPage} />);

    const getRevealAllNames = () => screen.queryAllByRole('button', { name: /^Reveal All/ }).map((button) => button.textContent);
    expect(getRevealAllNames()).toEqual(['Reveal All tickets for One', 'Reveal All tickets for Two']);
    vi.mocked(MutationConfigs.revealAllAccountTickets).mockReset().mockRejectedValueOnce(new Error('offline'));
    await user.click(screen.getByRole('button', { name: 'Reveal All tickets for One' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('These prizes could not be revealed. Please try again.');

    vi.mocked(MutationConfigs.revealAllAccountTickets).mockResolvedValueOnce({
      data: { data: { results: ['a1', 'a2', 'a3'].map((id) => toItem(id, 'PBX-TWO-KUJI', 'One', true)) } },
    } as unknown as Awaited<ReturnType<typeof MutationConfigs.revealAllAccountTickets>>);
    await user.click(screen.getByRole('button', { name: 'Reveal All tickets for One' }));
    fireEvent.ended(await screen.findByTestId('kuji-reveal-video'));
    const summary = await screen.findByRole('dialog', { name: 'Your prizes' });
    expect(within(summary).getByText('Prize of a2')).toBeInTheDocument();
    expect(within(summary).getByText('Prize of a3')).toBeInTheDocument();
    expect(within(summary).queryByText('Prize of a1')).not.toBeInTheDocument();
    await user.click(within(summary).getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(screen.getByRole('button', { name: /Prize of a2/ })).toHaveFocus());
    expect(MutationConfigs.revealAllAccountTickets).toHaveBeenLastCalledWith({ publicId: 'PBX-TWO-KUJI', productId: 'One-id' });
    expect(getRevealAllNames()).toEqual(['Reveal All tickets for Two']);
    expect(screen.getAllByRole('button', { name: /^Reveal ticket/ })).toHaveLength(3);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('preserves the empty state', () => {
    renderWithQueryClient(<KujiHistory initialPage={{ items: [], nextCursor: null }} />);
    expect(screen.getByText('No Kuji history yet')).toBeInTheDocument();
  });
});
