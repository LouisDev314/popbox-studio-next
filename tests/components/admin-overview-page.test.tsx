import { fireEvent, screen, within } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import AdminOverviewPage from '@/components/admin/overview/admin-overview-page';
import QueryConfigs from '@/configs/api/query-config';
import type { IAdminOverview, IOverviewOrder } from '@/interfaces/overview';
import { renderWithProviders } from '../test-utils';

const noSales = { orderCount: 0, netCents: 0 };
const noItems = { count: 0, items: [] };
const emptyOverview: IAdminOverview = {
  currency: 'CAD',
  sales: {
    last7Days: { online: noSales, event: noSales },
    last30Days: { online: noSales, event: noSales },
  },
  ordersToShip: noItems,
  ordersNeedingAttention: noItems,
  soldOut: noItems,
  lowStock: noItems,
};
const order: IOverviewOrder = {
  id: 'order-1',
  publicId: 'PBX-1',
  status: 'packed',
  totalCents: 12075,
  currency: 'CAD',
  paidAt: '2026-12-12T17:36:14.000Z',
  customerName: 'Test Buyer',
  shippingAddressReviewRequired: true,
  attentionMessage: null,
};

const answer = (overview: IAdminOverview) => ({
  data: { code: 200, success: true, message: 'Overview retrieved', data: overview },
  status: 200,
  statusText: 'OK',
  headers: {},
  config: { headers: new AxiosHeaders() },
}) as Awaited<ReturnType<typeof QueryConfigs.fetchAdminOverview>>;

const card = (name: string) => within(screen.getByRole('region', { name }));

describe('AdminOverviewPage', () => {
  let fetchOverview: MockInstance<typeof QueryConfigs.fetchAdminOverview>;

  beforeEach(() => {
    fetchOverview = vi.spyOn(QueryConfigs, 'fetchAdminOverview');
  });
  afterEach(() => vi.restoreAllMocks());

  it('adds website and event sales together and shows them apart', async () => {
    fetchOverview.mockResolvedValue(answer({
      ...emptyOverview,
      sales: {
        last7Days: { online: noSales, event: { orderCount: 1, netCents: 2000 } },
        last30Days: { online: { orderCount: 15, netCents: 177975 }, event: { orderCount: 5, netCents: 18000 } },
      },
    }));
    renderWithProviders(<AdminOverviewPage />);

    expect(await screen.findByText('$1,959.75')).toBeVisible();
    expect(card('Last 30 days').getByText('$1,779.75')).toBeVisible();
    expect(card('Last 30 days').getByText('15 orders')).toBeVisible();
    expect(card('Last 30 days').getByText('$180.00')).toBeVisible();
    expect(card('Last 7 days').getByText('1 order')).toBeVisible();
  });

  it('links to each order waiting to ship and says how many are not shown', async () => {
    fetchOverview.mockResolvedValue(answer({ ...emptyOverview, ordersToShip: { count: 23, items: [order] } }));
    renderWithProviders(<AdminOverviewPage />);

    const row = await screen.findByRole('link', { name: /Test Buyer/ });
    expect(row).toHaveAttribute('href', '/admin/orders/order-1');
    expect(row).toHaveTextContent('Packed');
    expect(row).toHaveTextContent('Address needs review');
    expect(row).toHaveTextContent('$120.75');
    expect(card('Waiting to ship').getByText('Showing 1 of 23.')).toBeVisible();
  });

  it('shows orders needing attention only when there are some', async () => {
    fetchOverview.mockResolvedValue(answer({
      ...emptyOverview,
      ordersNeedingAttention: { count: 1, items: [{ ...order, status: 'paid_needs_attention', attentionMessage: 'Tickets could not be assigned.' }] },
    }));
    const { unmount } = renderWithProviders(<AdminOverviewPage />);
    expect(await screen.findByText(/Tickets could not be assigned\./)).toBeVisible();
    unmount();

    fetchOverview.mockResolvedValue(answer(emptyOverview));
    renderWithProviders(<AdminOverviewPage />);
    expect(await screen.findByText('Everything has shipped.')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Needs attention' })).not.toBeInTheDocument();
  });

  it('lists low and sold-out items with a link to each product', async () => {
    fetchOverview.mockResolvedValue(answer({
      ...emptyOverview,
      lowStock: {
        count: 2,
        items: [
          { productId: 'kuji-1', name: 'Test Kuji', variantName: null, productType: 'kuji', available: 1 },
          { productId: 'charm-1', name: 'Test Charm', variantName: 'Blue', productType: 'standard', available: 2 },
        ],
      },
      soldOut: { count: 1, items: [{ productId: 'plush-1', name: 'Test Plush', variantName: null, productType: 'standard', available: 0 }] },
    }));
    renderWithProviders(<AdminOverviewPage />);

    expect(await screen.findByRole('link', { name: /Test Kuji.*1 ticket left/ })).toHaveAttribute('href', '/admin/products/kuji-1');
    expect(card('Running low').getByRole('link', { name: /Test Charm.*Blue.*2 left/ })).toBeVisible();
    expect(card('Sold out').getByRole('link', { name: /Test Plush/ })).toHaveAttribute('href', '/admin/products/plush-1');
  });

  it('says when it can’t load instead of showing zeros, and tries again', async () => {
    const response = { status: 403 } as AxiosResponse;
    fetchOverview.mockRejectedValueOnce(new AxiosError('Forbidden', undefined, undefined, undefined, response));
    fetchOverview.mockResolvedValue(answer(emptyOverview));
    renderWithProviders(<AdminOverviewPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('The overview could not be loaded.');
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Everything has shipped.')).toBeVisible();
  });
});
