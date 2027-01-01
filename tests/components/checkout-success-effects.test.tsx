import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CheckoutSuccessEffects,
  CheckoutSuccessFinalizing,
  OrderAccessLink,
} from '@/app/(store)/checkout/success/checkout-success-effects';
import QueryConfigs from '@/configs/api/query-config';
import { useCartStore } from '@/hooks/use-cart';
import { useCheckoutUiStore } from '@/hooks/use-checkout-ui';
import { useWishlistStore } from '@/hooks/use-wishlist';
import type { IOrderDetail, IOrderStatus } from '@/interfaces/order';
import { CART_STORAGE_KEY } from '@/utils/cart-storage';
import { CHECKOUT_ATTEMPT_STORAGE_KEY, CHECKOUT_DETAILS_STORAGE_KEY } from '@/utils/checkout';
import { WISHLIST_STORAGE_KEY } from '@/utils/wishlist';
import { resetAnalyticsStateForTests } from '@/lib/analytics';
import {
  createCartItem,
  createWishlistItem,
  VALID_PRODUCT_ID,
  VALID_VARIANT_ID,
} from '../fixtures';
import { createApiError } from '../api-error';
import { renderWithProviders } from '../test-utils';

const navigationMocks = vi.hoisted(() => ({
  refresh: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  // Like the real one, the same router on every render.
  useRouter: () => navigationMocks,
}));

const OTHER_PRODUCT_ID = '22222222-2222-4222-8222-222222222222';

function createOrderItem(
  productId: string,
  quantity: number,
  overrides: Partial<IOrderDetail['items'][number]> = {},
): IOrderDetail['items'][number] {
  return {
    id: `order-item-${productId}`,
    imageAltText: null,
    imageUrl: null,
    lineTotalCents: 4999 * quantity,
    metadata: null,
    productId,
    productName: overrides.productName ?? 'Ichiban Figure',
    productType: 'standard',
    variantId: VALID_VARIANT_ID,
    variantName: 'Default',
    variantSku: null,
    quantity,
    unitPriceCents: 4999,
    ...overrides,
  };
}

function addCartItem(
  item = createCartItem(),
  quantity = item.quantity,
) {
  return useCartStore.getState().addItem(item.product, quantity, item.variant);
}

function createOrder(
  status: IOrderStatus,
  items: IOrderDetail['items'] = [createOrderItem(VALID_PRODUCT_ID, 1)],
): IOrderDetail {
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
    items,
    paidAt: status === 'pending_payment' ? null : '2026-01-01T00:00:00.000Z',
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
    status,
    subtotalCents: 4999,
    discountCents: 0,
    taxCents: 0,
    tickets: [],
    totalCents: 4999,
  };
}

function createAccessResponse(pending: boolean) {
  return { data: { data: { pending } } } as Awaited<ReturnType<typeof QueryConfigs.fetchCheckoutSuccess>>;
}

function mockCheckoutSuccessAccess() {
  vi.spyOn(QueryConfigs, 'fetchCheckoutSuccess').mockResolvedValue(createAccessResponse(false));
}

function getPersistedCartItems(): Array<{ product: { id: string }; quantity: number }> {
  const storedValue = window.localStorage.getItem(CART_STORAGE_KEY);
  expect(storedValue).not.toBeNull();

  const parsedValue = JSON.parse(storedValue!) as {
    state: {
      items: Array<{ product: { id: string }; quantity: number }>;
    };
  };

  return parsedValue.state.items;
}

function getPersistedWishlistItems(): Array<{ id: string }> {
  const storedValue = window.localStorage.getItem(WISHLIST_STORAGE_KEY);
  expect(storedValue).not.toBeNull();

  const parsedValue = JSON.parse(storedValue!) as {
    state: {
      items: Array<{ id: string }>;
    };
  };

  return parsedValue.state.items;
}

function CheckoutSuccessEffectsHarness(props: { initialOrder: IOrderDetail }) {
  const [order, setOrder] = useState(props.initialOrder);

  return (
    <>
      <CheckoutSuccessEffects sessionId="cs_test_123" order={order} />
      <button
        type="button"
        onClick={() => setOrder({
          ...order,
          placedAt: '2026-01-02T00:00:00.000Z',
        })}
      >
        Refresh order
      </button>
    </>
  );
}

describe('CheckoutSuccessEffects', () => {
  beforeEach(() => {
    navigationMocks.refresh.mockReset();
    mockCheckoutSuccessAccess();
    resetAnalyticsStateForTests();
    window.localStorage.removeItem('popbox_ga_purchase_ids');
    window.localStorage.removeItem('popbox-cleaned-up-orders:v1');
    useCheckoutUiStore.setState({ checkoutSuccessCleanupSessionId: null });
    delete window.__popboxGaReady;
    delete window.__popboxGaStorefrontActive;
    delete window.gtag;
  });

  it('fires one purchase only after a pending order becomes finalized and does not resend after remount', async () => {
    window.__popboxGaReady = true;
    window.__popboxGaStorefrontActive = true;
    window.gtag = vi.fn();
    act(() => {
      useCartStore.getState().setHasHydrated(true);
      useWishlistStore.getState().setHasHydrated(true);
    });

    const { rerender, unmount } = renderWithProviders(
      <CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('pending_payment')} />,
    );

    expect(window.gtag).not.toHaveBeenCalledWith('event', 'purchase', expect.anything());

    rerender(<CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('paid')} />);

    await waitFor(() => {
      expect(window.gtag).toHaveBeenCalledWith('event', 'purchase', expect.anything());
    });
    expect(vi.mocked(window.gtag).mock.calls.filter((call) => call[1] === 'purchase')).toHaveLength(1);

    rerender(<CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('paid')} />);
    unmount();
    resetAnalyticsStateForTests();
    renderWithProviders(<CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('paid')} />);

    expect(vi.mocked(window.gtag).mock.calls.filter((call) => call[1] === 'purchase')).toHaveLength(1);
  });

  it('refreshes the server success page after a pending checkout finalizes', async () => {
    vi.mocked(QueryConfigs.fetchCheckoutSuccess)
      .mockResolvedValueOnce({
        data: {
          data: {
            pending: true,
            retryable: true,
            publicId: 'pbs-ORDER',
            status: 'pending_payment',
            message: 'Your payment was received. We are preparing your order details now.',
          },
        },
      } as Awaited<ReturnType<typeof QueryConfigs.fetchCheckoutSuccess>>)
      .mockResolvedValueOnce({
        data: {
          data: {
            pending: false,
            needsAttention: false,
            order: createOrder('paid'),
            publicId: 'pbs-ORDER',
          },
        },
      } as Awaited<ReturnType<typeof QueryConfigs.fetchCheckoutSuccess>>);
    vi.useFakeTimers();

    try {
      renderWithProviders(
        <CheckoutSuccessFinalizing
          isPaid
          message="Your payment was received. We are preparing your order details now."
          sessionId="cs_test_123"
        />,
      );

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_500);
      });

      expect(QueryConfigs.fetchCheckoutSuccess).toHaveBeenCalledTimes(2);
      expect(navigationMocks.refresh).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('refreshes again when the refreshed page still could not load the order', async () => {
    vi.mocked(QueryConfigs.fetchCheckoutSuccess).mockResolvedValue({
      data: { data: { pending: false, needsAttention: false, order: createOrder('paid'), publicId: 'pbs-ORDER' } },
    } as Awaited<ReturnType<typeof QueryConfigs.fetchCheckoutSuccess>>);
    vi.useFakeTimers();

    try {
      const { unmount } = renderWithProviders(<CheckoutSuccessFinalizing isPaid={false} message="Trying again." sessionId="cs_test_123" />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_500);
      });
      expect(navigationMocks.refresh).toHaveBeenCalledTimes(2);

      unmount();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(navigationMocks.refresh).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([{ failures: 0 }, { failures: 1 }])('opens the order links once access is granted, after $failures failures', async ({ failures }) => {
    let grantAccess = () => {};
    const access = new Promise<Awaited<ReturnType<typeof QueryConfigs.fetchCheckoutSuccess>>>((resolve) => {
      grantAccess = () => resolve(createAccessResponse(false));
    });
    const fetchAccess = vi.mocked(QueryConfigs.fetchCheckoutSuccess).mockReturnValue(access);
    for (let failure = 0; failure < failures; failure += 1) fetchAccess.mockRejectedValueOnce(new Error('offline'));

    renderWithProviders(
      <CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('paid')}>
        <OrderAccessLink href="/orders/pbs-ORDER/tickets" sessionId="cs_test_123">Reveal My Tickets!</OrderAccessLink>
      </CheckoutSuccessEffects>,
    );

    const heldLink = await screen.findByRole('link', { name: 'Reveal My Tickets!' });
    expect(heldLink).toHaveAttribute('aria-disabled', 'true');
    expect(heldLink).not.toHaveAttribute('href');

    grantAccess();
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Reveal My Tickets!' })).toHaveAttribute('href', '/orders/pbs-ORDER/tickets');
    }, { timeout: 3_000 });
    expect(fetchAccess).toHaveBeenCalledTimes(failures + 1);
  });

  it('forgets the paid checkout, so the same cart can be bought again in this tab', async () => {
    window.sessionStorage.setItem(CHECKOUT_ATTEMPT_STORAGE_KEY, '{}');
    window.sessionStorage.setItem(CHECKOUT_DETAILS_STORAGE_KEY, '{}');
    renderWithProviders(<CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('paid')} />);

    await waitFor(() => expect(window.sessionStorage.getItem(CHECKOUT_ATTEMPT_STORAGE_KEY)).toBeNull());
    expect(window.sessionStorage.getItem(CHECKOUT_DETAILS_STORAGE_KEY)).toBeNull();
  });

  it('keeps polling for about a minute, then offers Refresh and Contact and asks a paid shopper not to pay again', async () => {
    vi.mocked(QueryConfigs.fetchCheckoutSuccess).mockClear();
    vi.mocked(QueryConfigs.fetchCheckoutSuccess).mockResolvedValue({
      data: {
        data: {
          pending: true,
          retryable: true,
          publicId: 'pbs-ORDER',
          status: 'pending_payment',
          message: 'Your payment was received. We are preparing your order details now.',
        },
      },
    } as Awaited<ReturnType<typeof QueryConfigs.fetchCheckoutSuccess>>);
    vi.useFakeTimers();

    try {
      renderWithProviders(
        <CheckoutSuccessFinalizing
          isPaid
          message="Your payment was received. We are preparing your order details now."
          sessionId="cs_test_123"
        />,
      );

      expect(screen.getByRole('status')).toHaveTextContent('Finalizing your order…');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(31_000);
      });

      expect(vi.mocked(QueryConfigs.fetchCheckoutSuccess).mock.calls.length).toBeGreaterThanOrEqual(11);
      expect(screen.getByRole('status')).toHaveTextContent('We received your payment, so please don’t pay again');
      expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Contact Support' })).toHaveAttribute('href', '/contact');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps confirmation content hidden until local cart and wishlist cleanup completes', async () => {
    act(() => {
      addCartItem();
      useWishlistStore.getState().addWishlistItem(createWishlistItem());
      useCartStore.getState().setHasHydrated(false);
      useWishlistStore.getState().setHasHydrated(false);
    });

    renderWithProviders(
      <CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('paid')}>
        <h1>Order Confirmed!</h1>
      </CheckoutSuccessEffects>,
    );

    expect(screen.getByRole('status', { name: 'Preparing order confirmation' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Order Confirmed!' })).not.toBeInTheDocument();

    act(() => {
      useCartStore.getState().setHasHydrated(true);
      useWishlistStore.getState().setHasHydrated(true);
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Order Confirmed!' })).toBeInTheDocument();
    });
    expect(useCartStore.getState().items).toHaveLength(0);
    expect(useWishlistStore.getState().items).toHaveLength(0);
  });

  it('removes only purchased cart and wishlist items for paid orders', async () => {
    act(() => {
      addCartItem();
      addCartItem(
        createCartItem({
          product: {
            id: OTHER_PRODUCT_ID,
            name: 'Unrelated Figure',
            slug: 'unrelated-figure',
          },
        }),
      );
      useWishlistStore.getState().addWishlistItem(createWishlistItem());
      useWishlistStore.getState().addWishlistItem(
        createWishlistItem({
          id: OTHER_PRODUCT_ID,
          name: 'Unrelated Figure',
          slug: 'unrelated-figure',
        }),
      );
    });

    renderWithProviders(
      <CheckoutSuccessEffects
        sessionId="cs_test_123"
        order={createOrder('paid', [createOrderItem(VALID_PRODUCT_ID, 1)])}
      />,
    );

    await waitFor(() => {
      expect(useCartStore.getState().items).toHaveLength(1);
    });
    expect(useCartStore.getState().items[0]?.product.id).toBe(OTHER_PRODUCT_ID);
    expect(useWishlistStore.getState().items).toEqual([
      expect.objectContaining({ id: OTHER_PRODUCT_ID }),
    ]);
    expect(getPersistedCartItems()).toEqual([
      expect.objectContaining({
        product: expect.objectContaining({ id: OTHER_PRODUCT_ID }),
        quantity: 1,
      }),
    ]);
    expect(getPersistedWishlistItems()).toEqual([
      expect.objectContaining({ id: OTHER_PRODUCT_ID }),
    ]);
  });

  it('keeps extra pieces of the same item that were added after paying', async () => {
    act(() => {
      addCartItem(createCartItem(), 3);
    });

    renderWithProviders(
      <CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('paid')} />,
    );

    await waitFor(() => {
      expect(useCartStore.getState().items).toEqual([expect.objectContaining({ quantity: 2 })]);
    });
    expect(getPersistedCartItems()).toEqual([expect.objectContaining({ quantity: 2 })]);
  });

  it('leaves a new cart, wishlist and checkout alone when the confirmation is opened again', async () => {
    act(() => { addCartItem(); });
    const { unmount } = renderWithProviders(<CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('paid')} />);
    await waitFor(() => expect(useCartStore.getState().items).toHaveLength(0));
    unmount();

    act(() => {
      addCartItem(createCartItem(), 2);
      useWishlistStore.getState().addWishlistItem(createWishlistItem());
      useCheckoutUiStore.setState({ checkoutSuccessCleanupSessionId: null });
    });
    window.sessionStorage.setItem(CHECKOUT_ATTEMPT_STORAGE_KEY, '{}');
    renderWithProviders(
      <CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('paid')}><h1>Order Confirmed!</h1></CheckoutSuccessEffects>,
    );

    expect(await screen.findByRole('heading', { name: 'Order Confirmed!' })).toBeInTheDocument();
    expect(useCartStore.getState().items).toEqual([expect.objectContaining({ quantity: 2 })]);
    expect(useWishlistStore.getState().items).toHaveLength(1);
    expect(window.sessionStorage.getItem(CHECKOUT_ATTEMPT_STORAGE_KEY)).toBe('{}');
  });

  it('offers another try when access is never granted, and opens the link once it is', async () => {
    const fetchAccess = vi.mocked(QueryConfigs.fetchCheckoutSuccess).mockResolvedValue(createAccessResponse(true));
    vi.useFakeTimers({ shouldAdvanceTime: true });

    try {
      renderWithProviders(<OrderAccessLink href="/orders/pbs-ORDER" sessionId="cs_test_123">View Order Details</OrderAccessLink>);
      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
      expect(screen.queryByRole('link')).not.toBeInTheDocument();

      fetchAccess.mockResolvedValue(createAccessResponse(false));
      act(() => screen.getByRole('button', { name: /Try again/ }).click());
      expect(await screen.findByRole('link', { name: 'View Order Details' })).toHaveAttribute('href', '/orders/pbs-ORDER');
    } finally {
      vi.useRealTimers();
    }
  });

  it('reloads the page as soon as the backend says nothing was paid, and promises nothing', async () => {
    vi.mocked(QueryConfigs.fetchCheckoutSuccess).mockRejectedValue(createApiError(409, 'CHECKOUT_NOT_PAID', 'Not paid'));
    renderWithProviders(<CheckoutSuccessFinalizing isPaid={false} message="Trying again." sessionId="cs_test_123" />);

    await waitFor(() => expect(navigationMocks.refresh).toHaveBeenCalled());
    expect(screen.getByRole('status')).toHaveTextContent('Checking your order…');
  });

  it('cleans local cart and wishlist even when checkout access bootstrap fails', async () => {
    vi.mocked(QueryConfigs.fetchCheckoutSuccess).mockRejectedValueOnce(new Error('bootstrap failed'));

    act(() => {
      addCartItem();
      useWishlistStore.getState().addWishlistItem(createWishlistItem());
    });

    renderWithProviders(
      <CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('paid')} />,
    );

    await waitFor(() => {
      expect(useCartStore.getState().items).toHaveLength(0);
    });
    expect(QueryConfigs.fetchCheckoutSuccess).toHaveBeenCalledWith('cs_test_123');
    expect(useWishlistStore.getState().items).toHaveLength(0);
    expect(getPersistedCartItems()).toHaveLength(0);
    expect(getPersistedWishlistItems()).toHaveLength(0);
  });

  it.each<IOrderStatus>(['paid_needs_attention', 'packed', 'shipped', 'delivered'])(
    'removes purchased cart items for finalized %s orders',
    async (status) => {
      act(() => {
        addCartItem();
      });

      renderWithProviders(
        <CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder(status)} />,
      );

      await waitFor(() => {
        expect(useCartStore.getState().items).toHaveLength(0);
      });
    },
  );

  it.each<IOrderStatus>(['pending_payment', 'cancelled', 'refunded', 'expired'])(
    'does not modify cart or wishlist for non-finalized %s orders',
    async (status) => {
      act(() => {
        addCartItem();
        useWishlistStore.getState().addWishlistItem(createWishlistItem());
      });

      renderWithProviders(
        <CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder(status)} />,
      );

      await waitFor(() => {
        expect(QueryConfigs.fetchCheckoutSuccess).toHaveBeenCalledWith('cs_test_123');
      });
      expect(useCartStore.getState().items).toHaveLength(1);
      expect(useWishlistStore.getState().items).toHaveLength(1);
      expect(getPersistedCartItems()).toHaveLength(1);
      expect(getPersistedWishlistItems()).toHaveLength(1);
    },
  );

  it('brings the store header back for a refunded order', async () => {
    renderWithProviders(<CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('refunded')} />);

    await waitFor(() => {
      expect(useCheckoutUiStore.getState().checkoutSuccessCleanupSessionId).toBe('cs_test_123');
    });
  });

  it('ends a stale checkout lock before removing purchased cart items', async () => {
    act(() => {
      addCartItem();
      useCheckoutUiStore.getState().beginCheckout();
    });

    renderWithProviders(
      <CheckoutSuccessEffects sessionId="cs_test_123" order={createOrder('paid')} />,
    );

    await waitFor(() => {
      expect(useCartStore.getState().items).toHaveLength(0);
    });
    expect(useCheckoutUiStore.getState().isCheckingOut).toBe(false);
  });

  it('runs targeted cleanup only once for the same successful order effect', async () => {
    const originalRemovePurchasedLines = useCartStore.getState().removePurchasedLines;
    const removePurchasedLines = vi.fn(originalRemovePurchasedLines);

    act(() => {
      useCartStore.setState({ removePurchasedLines });
      addCartItem();
    });

    try {
      renderWithProviders(<CheckoutSuccessEffectsHarness initialOrder={createOrder('paid')} />);

      await waitFor(() => {
        expect(removePurchasedLines).toHaveBeenCalledTimes(1);
      });

      await userEvent.click(screen.getByRole('button', { name: 'Refresh order' }));

      await waitFor(() => {
        expect(removePurchasedLines).toHaveBeenCalledTimes(1);
      });
    } finally {
      act(() => {
        useCartStore.setState({ removePurchasedLines: originalRemovePurchasedLines });
      });
    }
  });
});
