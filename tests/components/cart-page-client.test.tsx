import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import CartPageClient from '@/app/(store)/cart/page-client';
import { useCartStore } from '@/hooks/use-cart';
import { useCheckoutUiStore } from '@/hooks/use-checkout-ui';
import { createCartItem } from '../fixtures';
import { renderWithProviders, resetStores } from '../test-utils';

vi.mock('@/components/cart/checkout-button', () => ({
  CheckoutButton: ({ className, label = 'Check Out' }: { className?: string; label?: string }) => (
    <button type="button" className={className}>
      {label}
    </button>
  ),
}));

describe('CartPageClient', () => {
  it('explains when migration removes every legacy standard item', () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [],
        migrationNotice: {
          code: 'legacy_standard_variants_removed',
          removedCount: 2,
        },
      });
    });

    renderWithProviders(<CartPageClient />);

    expect(screen.getByText(/Some outdated standard items were removed/)).toBeInTheDocument();
    expect(screen.getByText('2 items removed.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your cart is empty' })).toBeInTheDocument();
  });

  it('shows a shipping and returns reminder for standard carts', () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartPageClient />);

    expect(screen.queryByRole('link', { name: 'Shipping & Returns' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shipping & Returns Policy' })).toHaveAttribute('href', '/legal/shipping-returns');
  });

  it('keeps cart lines free of collection badges', () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [
          createCartItem({
            product: {
              collections: [
                {
                  id: 'collection-featured',
                  name: 'Featured',
                  slug: 'featured',
                },
                {
                  id: 'collection-limited',
                  name: 'Limited Run',
                  slug: 'limited-run',
                },
              ],
            },
          }),
        ],
      });
    });

    renderWithProviders(<CartPageClient />);

    expect(screen.queryByText('Featured')).not.toBeInTheDocument();
    expect(screen.queryByText('Limited Run')).not.toBeInTheDocument();
    expect(screen.queryByText('Featured +1')).not.toBeInTheDocument();
  });

  it('shows generic regional shipping policy before an address is known', async () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem({ product: { priceCents: 14899 } })],
      });
    });

    renderWithProviders(<CartPageClient />);

    expect(screen.getByText('Enter address')).toBeInTheDocument();
    expect(await screen.findByText(/away from free shipping across Canada/)).toBeInTheDocument();
    expect(screen.queryByText(/in Calgary/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Backend quote/i)).not.toBeInTheDocument();
  });

  it('shows the unit price under a multi-item total and hides the placeholder variant', () => {
    resetStores();
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [
          createCartItem({ quantity: 3, product: { priceCents: 1699 } }),
          createCartItem({
            id: 'cart-item-2',
            product: { id: '55555555-5555-4555-8555-555555555555', productType: 'kuji', priceCents: 2000 },
            quantity: 2,
          }),
        ],
      });
    });

    renderWithProviders(<CartPageClient />);

    expect(screen.getByText('$50.97')).toBeInTheDocument();
    expect(screen.getByText('$16.99 each')).toBeInTheDocument();
    expect(screen.getByText('$20.00 / ticket')).toBeInTheDocument();
    expect(screen.queryByText(/Variant:/)).not.toBeInTheDocument();
  });

  it('uses a focused two-column checkout layout on desktop', () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartPageClient />);

    expect(screen.getByTestId('cart-checkout-layout')).toHaveClass(
      'mx-auto',
      'max-w-6xl',
      'lg:grid-cols-[minmax(0,40rem)_22rem]',
      'xl:grid-cols-[minmax(0,42rem)_23rem]',
    );
    expect(screen.getByTestId('cart-summary-column')).toHaveClass('lg:sticky', 'lg:top-24');
  });

  it('does not infer free shipping from a client cart subtotal', async () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem({ product: { priceCents: 14900 } })],
      });
    });

    renderWithProviders(<CartPageClient />);

    expect(await screen.findByText('Free shipping across Canada.')).toBeInTheDocument();
    expect(screen.queryByText(/^Free$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Free shipping unlocked/)).not.toBeInTheDocument();
  });

  it('shows a kuji-specific reminder when the cart contains kuji items', () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem({ product: { productType: 'kuji' } })],
      });
    });

    renderWithProviders(<CartPageClient />);

    expect(screen.getByTestId('cart-checkout-terms-notice')).toHaveTextContent('All sales are final, including Kuji results.');
  });

  it('removes a cart item without showing a success alert', async () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    const { container } = renderWithProviders(<CartPageClient />);
    const removeButton = container.querySelector('article button[class*="text-destructive"]');

    expect(removeButton).not.toBeNull();

    await userEvent.click(removeButton as HTMLButtonElement);

    expect(useCartStore.getState().items).toHaveLength(0);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('keeps cart controls inert while checkout handoff is pending', async () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
      useCheckoutUiStore.getState().beginCheckout();
    });

    const { container } = renderWithProviders(<CartPageClient />);
    const removeButton = container.querySelector('article button[class*="text-destructive"]');
    const lockedRegion = screen.getByTestId('cart-checkout-shell');
    const overlay = screen.getByRole('status', { name: /Preparing secure checkout/i });

    expect(overlay.parentElement).toBe(document.body);
    expect(overlay).toHaveClass('fixed', 'inset-0', 'z-[2147483647]', 'pointer-events-auto');
    expect(lockedRegion).toHaveAttribute('inert');
    expect(removeButton).toBeDisabled();
    expect(document.documentElement).toHaveStyle({ overflow: 'hidden' });
    expect(document.body).toHaveStyle({ overflow: 'hidden' });

    await userEvent.click(removeButton as HTMLButtonElement);

    expect(useCartStore.getState().items).toHaveLength(1);
  });

  it('keeps focus on the cart and restores a removed line in place with Undo', async () => {
    resetStores();
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [
          createCartItem({ id: 'line-a', product: { id: 'product-a', name: 'Alpha Figure', slug: 'alpha' } }),
          createCartItem({ id: 'line-b', product: { id: 'product-b', name: 'Beta Plush', slug: 'beta' } }),
        ],
      });
    });

    renderWithProviders(<CartPageClient />);

    await userEvent.click(screen.getByRole('button', { name: 'Remove Alpha Figure from cart' }));

    expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus();
    expect(useCartStore.getState().items.map((item) => item.id)).toEqual(['line-b']);

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(useCartStore.getState().items.map((item) => item.id)).toEqual(['line-a', 'line-b']);
    expect(screen.getByRole('button', { name: 'Remove Alpha Figure from cart' })).toHaveFocus();
  });
});
