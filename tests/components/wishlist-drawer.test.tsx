/* eslint-disable @next/next/no-img-element */

import { type ImgHTMLAttributes, useState } from 'react';
import {
  act,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { http, HttpResponse } from 'msw';
import { WishlistDrawer } from '@/components/wishlist/wishlist-drawer';
import { useCartStore } from '@/hooks/use-cart';
import { useWishlistStore } from '@/hooks/use-wishlist';
import { createProductCard, createWishlistItem } from '../fixtures';
import { server } from '../msw/server';
import {
  renderWithProviders,
  resetStores,
} from '../test-utils';

vi.mock('next/image', () => ({
  default: ({
    alt,
    fill: _fill,
    priority: _priority,
    ...props
  }: ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean;
    priority?: boolean;
  }) => <img {...props} alt={alt ?? ''} />,
}));

const defaultVariant = {
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Default',
  priceCents: 4999,
  sortOrder: 0,
  isAvailable: true,
};

function mockProduct(overrides: Record<string, unknown> = {}) {
  server.use(http.get('*/api/v1/products/:slug', () => HttpResponse.json({
    code: 200,
    success: true,
    message: 'OK',
    data: { ...createProductCard(), kujiPrizes: [], tags: [], sku: null, variants: [defaultVariant], ...overrides },
  })));
}

async function openWishlist() {
  act(() => {
    useWishlistStore.setState({ hasHydrated: true, items: [createWishlistItem()] });
  });
  renderWithProviders(<WishlistDrawerHarness />);
  await userEvent.click(screen.getByRole('button', { name: 'Open wishlist' }));
}

interface IWishlistDrawerHarnessProps {
  onClose?: () => void;
}

function WishlistDrawerHarness(props: IWishlistDrawerHarnessProps) {
  const { onClose } = props;
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button id="wishlist-trigger" type="button" onClick={() => setIsOpen(true)}>
        Open wishlist
      </button>
      <WishlistDrawer
        isOpen={isOpen}
        onClose={() => {
          onClose?.();
          setIsOpen(false);
        }}
        triggerButtonId="wishlist-trigger"
      />
    </>
  );
}

describe('WishlistDrawer', () => {
  beforeEach(() => {
    resetStores();
    mockProduct();
  });

  it('closes the continue shopping action and restores focus without navigation', async () => {
    act(() => {
      useWishlistStore.setState({
        hasHydrated: true,
        items: [],
      });
    });

    const onClose = vi.fn();
    renderWithProviders(<WishlistDrawerHarness onClose={onClose} />);

    const triggerButton = screen.getByRole('button', { name: 'Open wishlist' });
    await userEvent.click(triggerButton);

    await userEvent.click(screen.getByRole('button', { name: 'Continue Shopping' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(triggerButton).toHaveFocus();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('removes a wishlist item without a normal success alert', async () => {
    act(() => {
      useWishlistStore.setState({
        hasHydrated: true,
        items: [createWishlistItem()],
      });
    });

    renderWithProviders(<WishlistDrawerHarness />);

    await userEvent.click(screen.getByRole('button', { name: 'Open wishlist' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove Ichiban Figure from wishlist' }));

    expect(useWishlistStore.getState().items).toHaveLength(0);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('adds an in-stock item to the cart and keeps it on the wishlist', async () => {
    await openWishlist();

    await userEvent.click(await screen.findByRole('button', { name: 'Add Ichiban Figure to cart' }));

    expect(screen.getByText('Added')).toBeInTheDocument();
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCartStore.getState().items[0]).toMatchObject({ quantity: 1, variant: { id: defaultVariant.id } });
    expect(useWishlistStore.getState().items).toHaveLength(1);
  });

  it('sends the shopper to the product page when there is a variant to choose', async () => {
    mockProduct({ variants: [defaultVariant, { ...defaultVariant, id: 'second', name: 'Second' }] });
    await openWishlist();

    expect(await screen.findByRole('link', { name: 'Choose options for Ichiban Figure' }))
      .toHaveAttribute('href', '/products/ichiban-figure');
    expect(screen.queryByRole('button', { name: /to cart$/ })).not.toBeInTheDocument();
  });

  it('marks sold-out items and offers no way to add them', async () => {
    mockProduct({ isSoldOut: true, variants: [{ ...defaultVariant, isAvailable: false }] });
    await openWishlist();

    expect(await screen.findByText(/Sold out/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /to cart$/ })).not.toBeInTheDocument();
  });

  it('says when a saved product is gone, and still shows the item if the lookup fails', async () => {
    server.use(http.get('*/api/v1/products/:slug', () => new HttpResponse(null, { status: 404 })));
    await openWishlist();

    expect(await screen.findByText(/No longer available/)).toBeInTheDocument();
    expect(screen.getByText(/\$49\.99/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Ichiban Figure from wishlist' })).toBeInTheDocument();
  });
});
