/* eslint-disable @next/next/no-img-element */

import { type ImgHTMLAttributes, useState } from 'react';
import {
  act,
  fireEvent,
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
import { CartDrawer } from '@/components/cart/cart-drawer';
import { useCartStore } from '@/hooks/use-cart';
import QueryConfigs from '@/configs/api/query-config';
import { createCartItem, createInvalidCartItem } from '../fixtures';
import {
  renderWithProviders,
  resetStores,
} from '../test-utils';

const push = vi.fn();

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

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push,
  }),
}));

vi.mock('@/components/cart/checkout-button', () => ({
  CheckoutButton: ({ className, label = 'Check Out' }: { className?: string; label?: string }) => (
    <button type="button" className={className}>
      {label}
    </button>
  ),
}));

interface ICartDrawerHarnessProps {
  onClose?: () => void;
}

function CartDrawerHarness(props: ICartDrawerHarnessProps) {
  const { onClose } = props;
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button id="cart-trigger" type="button" onClick={() => setIsOpen(true)}>
        Open cart
      </button>
      <CartDrawer
        isOpen={isOpen}
        onClose={() => {
          onClose?.();
          setIsOpen(false);
        }}
        triggerButtonId="cart-trigger"
      />
    </>
  );
}

describe('CartDrawer', () => {
  beforeEach(() => {
    push.mockReset();
    resetStores();
  });

  it('does not request shipping for a closed drawer, then loads it once when an eligible cart opens', async () => {
    useCartStore.setState({ hasHydrated: true, items: [createCartItem()] });
    const fetchSettings = vi.spyOn(QueryConfigs, 'fetchPublicShippingSettings');
    renderWithProviders(<CartDrawerHarness />);

    expect(fetchSettings).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));
    await screen.findByText(/away from free shipping across Canada/);

    expect(fetchSettings).toHaveBeenCalledOnce();
  });

  it.each([
    { label: 'empty', invalidItems: [] },
    { label: 'invalid-only', invalidItems: [createInvalidCartItem()] },
  ])('does not request shipping for an open $label cart', async ({ invalidItems }) => {
    useCartStore.setState({ hasHydrated: true, items: [], invalidItems });
    const fetchSettings = vi.spyOn(QueryConfigs, 'fetchPublicShippingSettings');
    renderWithProviders(<CartDrawerHarness />);

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));

    expect(fetchSettings).not.toHaveBeenCalled();
  });

  it('shows the migration notice when no legacy standard items survive', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [],
        migrationNotice: {
          code: 'legacy_standard_variants_removed',
          removedCount: 1,
        },
      });
    });

    renderWithProviders(<CartDrawerHarness />);

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));

    expect(screen.getByText(/Some outdated standard items were removed/)).toBeInTheDocument();
    expect(screen.getByText('1 item removed.')).toBeInTheDocument();
    expect(screen.getByText('Your cart is empty')).toBeInTheDocument();
  });

  it('closes the empty-state continue shopping action and restores focus without navigation', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [],
      });
    });

    const onClose = vi.fn();
    renderWithProviders(<CartDrawerHarness onClose={onClose} />);

    const triggerButton = screen.getByRole('button', { name: 'Open cart' });
    await userEvent.click(triggerButton);

    await userEvent.click(screen.getByRole('button', { name: 'Continue Shopping' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(triggerButton).toHaveFocus();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('closes the drawer close action and restores focus without navigation', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    const onClose = vi.fn();
    renderWithProviders(<CartDrawerHarness onClose={onClose} />);

    const triggerButton = screen.getByRole('button', { name: 'Open cart' });
    await userEvent.click(triggerButton);

    await userEvent.click(screen.getByRole('button', { name: 'Close drawer' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(triggerButton).toHaveFocus();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('removes a cart item without showing a success alert', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartDrawerHarness />);

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));
    await userEvent.click(screen.getByRole('button', { name: /^Remove .* from cart$/ }));

    expect(useCartStore.getState().items).toHaveLength(0);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('offers Undo in place of a removed line and focuses it', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartDrawerHarness />);

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));
    await userEvent.click(screen.getByRole('button', { name: /^Remove .* from cart$/ }));

    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(undo).toHaveFocus();
    expect(screen.getByTestId('cart-removed-line')).toHaveTextContent(/^Removed .+\./);

    await userEvent.click(undo);

    expect(useCartStore.getState().items).toHaveLength(1);
    expect(screen.queryByTestId('cart-removed-line')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Remove .* from cart$/ })).toHaveFocus();
  });

  it('clears the cart in one press, and Undo brings every line back in order', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartDrawerHarness />);

    act(() => {
      useCartStore.setState({
        items: [
          createCartItem({ id: 'line-a', product: { id: 'product-a', name: 'Alpha Figure', slug: 'alpha' } }),
          createCartItem({ id: 'line-b', product: { id: 'product-b', name: 'Beta Plush', slug: 'beta' } }),
        ],
      });
    });

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear cart' }));

    expect(useCartStore.getState().items).toHaveLength(0);
    expect(screen.getByTestId('cart-removed-line')).toHaveTextContent('Your cart was cleared.');
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveFocus();

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(useCartStore.getState().items.map((item) => item.id)).toEqual(['line-a', 'line-b']);
    expect(screen.getByRole('button', { name: 'Clear cart' })).toHaveFocus();
  });

  it('does not duplicate a product that was added again before Undo', async () => {
    const product = { id: 'product-a', name: 'Alpha Figure', slug: 'alpha' };
    act(() => {
      useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem({ id: 'line-a', product })] });
    });

    renderWithProviders(<CartDrawerHarness />);

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear cart' }));
    act(() => {
      useCartStore.setState({ items: [createCartItem({ id: 'line-a-again', product })] });
    });
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(useCartStore.getState().items.map((item) => item.id)).toEqual(['line-a-again']);
  });

  it('shows a shipping and returns reminder for standard carts in the drawer', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartDrawerHarness />);

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));

    expect(screen.getByRole('link', { name: 'Shipping & Returns' })).toHaveAttribute('href', '/legal/shipping-returns');
    expect(screen.queryByText(/Kuji items are random draw and final sale/i)).not.toBeInTheDocument();
  });

  it('closes the drawer when the shipping and returns link is clicked', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    const onClose = vi.fn();
    renderWithProviders(<CartDrawerHarness onClose={onClose} />);

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));
    const policyLink = screen.getByRole('link', { name: 'Shipping & Returns' });

    expect(policyLink).toHaveAttribute('href', '/legal/shipping-returns');

    policyLink.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(policyLink);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('shows a single nationwide shipping line in the drawer footer', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem({ product: { priceCents: 14899 } })],
      });
    });

    renderWithProviders(<CartDrawerHarness />);

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));

    expect(screen.getByText('Calculated at checkout')).toBeInTheDocument();
    expect(await screen.findByText(/away from free shipping across Canada/)).toBeInTheDocument();
    expect(screen.queryByText(/in Calgary/)).not.toBeInTheDocument();
    expect(screen.queryByText(/tax/i)).not.toBeInTheDocument();
  });

  it('routes checkout to the cart page for contact and shipping details', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    const onClose = vi.fn();
    renderWithProviders(<CartDrawerHarness onClose={onClose} />);

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));
    await userEvent.click(screen.getByRole('button', { name: 'View Cart' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/cart');
  });

  it('does not infer free shipping in the drawer from the client subtotal', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem({ product: { priceCents: 14900 } })],
      });
    });

    renderWithProviders(<CartDrawerHarness />);

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));

    expect(screen.getByText('Calculated at checkout')).toBeInTheDocument();
    expect(await screen.findByText('Free shipping across Canada.')).toBeInTheDocument();
    expect(screen.queryByText(/on orders over/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Free$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Free shipping unlocked/)).not.toBeInTheDocument();
  });

  it('keeps the drawer footer free of the kuji final-sale reminder', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem({ product: { productType: 'kuji' } })],
      });
    });

    renderWithProviders(<CartDrawerHarness />);

    await userEvent.click(screen.getByRole('button', { name: 'Open cart' }));

    expect(screen.queryByText(/Kuji items are random draw and final sale/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shipping & Returns' })).toHaveAttribute('href', '/legal/shipping-returns');
  });

  it('links each line to its product and shows the unit price beside a multi-item total', async () => {
    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem({ quantity: 2, product: { priceCents: 1699 } })],
      });
    });

    renderWithProviders(<CartDrawer isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByRole('link', { name: 'Ichiban Figure' })).toHaveAttribute('href', '/products/ichiban-figure');
    expect(screen.getByText('$33.98 · $16.99 each')).toBeInTheDocument();
    expect(screen.queryByText(/Variant:/)).not.toBeInTheDocument();
  });
});
