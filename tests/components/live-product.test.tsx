import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { KujiPurchasePanel, LiveKujiPrizes } from '@/components/product/live-kuji';
import { StandardProductPurchasePanel } from '@/components/product/standard-product-purchase-panel';
import type { IProduct } from '@/interfaces/product';
import { createProductCard } from '@/tests/fixtures';
import { server } from '../msw/server';
import { renderWithProviders } from '../test-utils';

const variant = (id: string, isAvailable: boolean, priceCents = 2499) => (
  { id, name: id, priceCents, sortOrder: 0, isAvailable }
);

function createProduct(overrides: Partial<IProduct>): IProduct {
  return { ...createProductCard(), sku: null, tags: [], kujiPrizes: [], createdAt: '2026-01-01T00:00:00.000Z', ...overrides };
}

function createKuji(remaining: number, priceCents = 1500): IProduct {
  return createProduct({
    productType: 'kuji',
    priceCents,
    inventory: { onHand: remaining, reserved: 0, available: remaining, lowStockThreshold: 0 },
    ticketSummary: { remainingTickets: remaining, totalTickets: 80 },
    kujiPrizes: [{
      id: 'prize-a', prizeCode: 'A', prizeTier: 'A', name: 'Figure', description: null, imageUrl: null,
      initialQuantity: 80, remainingQuantity: remaining, sortOrder: 0,
    }],
  });
}

function serveLive(product: IProduct) {
  let requests = 0;
  server.use(http.get('/api/v1/products/:slug', () => {
    requests += 1;
    return HttpResponse.json({ code: 200, success: true, message: 'OK', data: product });
  }));
  return () => requests;
}

it('switches a kuji to live tickets, prizes and price with one request', async () => {
  const saved = createKuji(40);
  const getRequests = serveLive(createKuji(0, 1800));

  renderWithProviders(<><KujiPurchasePanel product={saved} /><LiveKujiPrizes product={saved} /></>);

  expect(screen.getByText('$15.00')).toBeInTheDocument();
  expect(screen.getByTestId('add-to-cart')).toHaveAttribute('aria-disabled', 'false');
  expect(await screen.findByText('$18.00')).toBeInTheDocument();
  expect(screen.getByTestId('product-inventory-status')).toHaveAttribute('data-inventory-status', 'sold_out');
  expect(screen.queryByText(/^40/)).not.toBeInTheDocument();
  expect(getRequests()).toBe(1);
});

it('keeps the saved product when live stock can’t be loaded', async () => {
  let requests = 0;
  server.use(http.get('/api/v1/products/:slug', () => {
    requests += 1;
    return new HttpResponse(null, { status: 503 });
  }));

  renderWithProviders(<KujiPurchasePanel product={createKuji(40)} />);

  await waitFor(() => expect(requests).toBeGreaterThan(0));
  expect(screen.getByText('$15.00')).toBeInTheDocument();
  expect(screen.getByTestId('add-to-cart')).toHaveAttribute('aria-disabled', 'false');
});

it('shows the chosen variant as sold out instead of switching to another one', async () => {
  const saved = createProduct({ defaultVariantId: 'Small', variants: [variant('Small', true), variant('Large', true)] });
  serveLive({ ...saved, defaultVariantId: 'Large', variants: [variant('Small', false), variant('Large', true, 2999)] });

  renderWithProviders(<StandardProductPurchasePanel product={saved} />);

  expect(screen.getByRole('radio', { name: 'Small' })).toBeChecked();
  await waitFor(() => expect(screen.getByTestId('add-to-cart')).toHaveAttribute('aria-disabled', 'true'));
  expect(screen.getByRole('radio', { name: /Small/ })).toBeChecked();
  expect(screen.getByText('$24.99')).toBeInTheDocument();
});

it('picks the live default when the saved product had none', async () => {
  const saved = createProduct({ defaultVariantId: null, variants: [variant('Small', false), variant('Large', false)] });
  serveLive({ ...saved, defaultVariantId: 'Large', variants: [variant('Small', false), variant('Large', true, 2999)] });

  renderWithProviders(<StandardProductPurchasePanel product={saved} />);

  await waitFor(() => expect(screen.getByRole('radio', { name: 'Large' })).toBeChecked());
  expect(screen.getByTestId('add-to-cart')).toHaveAttribute('aria-disabled', 'false');
});
