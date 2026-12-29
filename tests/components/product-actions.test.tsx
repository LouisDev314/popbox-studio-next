import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductActions } from '@/components/product/product-actions';
import { useCartStore } from '@/hooks/use-cart';
import { useWishlistStore } from '@/hooks/use-wishlist';
import { type IProduct } from '@/interfaces/product';
import { mapProductToWishlistItem } from '@/utils/wishlist';
import { createCartItem, createProductCard } from '../fixtures';
import { renderWithProviders, resetStores } from '../test-utils';

const flyProductImageToTargetMock = vi.hoisted(() => vi.fn());
const originalNavigatorClipboard = navigator.clipboard;
const originalNavigatorShare = navigator.share;

vi.mock('@/lib/ui/fly-to-target', () => ({
  flyProductImageToTarget: flyProductImageToTargetMock,
}));

function createProduct(overrides: Partial<IProduct> = {}): IProduct {
  const productCard = createProductCard(overrides);

  return {
    ...productCard,
    createdAt: overrides.createdAt ?? '2026-01-01T00:00:00.000Z',
    kujiPrizes: overrides.kujiPrizes ?? [],
    sku: overrides.sku ?? 'SKU-001',
    tags: overrides.tags ?? [],
    variants: overrides.productType === 'kuji'
      ? []
      : overrides.variants ?? [{
        id: '33333333-3333-4333-8333-333333333333',
        name: 'Default',
        priceCents: overrides.priceCents ?? 4999,
        sortOrder: 0,
        isAvailable: true,
      }],
    updatedAt: overrides.updatedAt ?? '2026-01-01T00:00:00.000Z',
  };
}

const soldOutVariants = [{ id: 'sold-out', name: 'Default', priceCents: 2000, sortOrder: 0, isAvailable: false }];

function mockNavigatorClipboard(writeText?: (text: string) => Promise<void>) {
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: writeText
      ? {
        writeText,
      }
      : undefined,
  });
}

function mockNavigatorShare(share?: typeof navigator.share) {
  Object.defineProperty(window.navigator, 'share', {
    configurable: true,
    value: share,
  });
}

function completeActionFeedback() {
  act(() => {
    vi.advanceTimersByTime(1200);
  });
}

describe('ProductActions', () => {
  beforeEach(() => {
    resetStores();
    flyProductImageToTargetMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    mockNavigatorClipboard(originalNavigatorClipboard?.writeText?.bind(originalNavigatorClipboard));
    mockNavigatorShare(originalNavigatorShare);
    window.history.replaceState({}, '', '/');
  });

  it('renders share and wishlist secondary actions', () => {
    renderWithProviders(<ProductActions product={createProduct()} />);

    expect(screen.getByRole('button', { name: /share product/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to Wishlist' })).toBeInTheDocument();
  });

  it.each(['standard', 'kuji'] as const)('shows the delivery facts right after Add to Cart on %s products', (productType) => {
    renderWithProviders(
      <ProductActions assurance={<p>Delivery facts</p>} product={createProduct({ productType })} />,
    );

    const facts = screen.getByText('Delivery facts');
    const isBefore = (first: HTMLElement, second: HTMLElement) => (
      Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)
    );

    expect(isBefore(screen.getByTestId('add-to-cart'), facts)).toBe(true);
    expect(isBefore(facts, screen.getByTestId('wishlist-toggle'))).toBe(true);
  });

  it('keeps the Kuji purchase card free of legal helper copy', () => {
    renderWithProviders(<ProductActions product={createProduct({ productType: 'kuji' })} />);

    expect(screen.queryByText(/random|odds/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'FAQ' })).not.toBeInTheDocument();
  });

  it('stops the Kuji quantity at 20 tickets per order when more remain', () => {
    renderWithProviders(
      <ProductActions
        product={createProduct({
          productType: 'kuji',
          inventory: { onHand: 80, reserved: 0, available: 80, lowStockThreshold: 5 },
        })}
      />,
    );

    const increase = screen.getByRole('button', { name: 'Increase quantity' });
    for (let step = 0; step < 25; step += 1) {
      fireEvent.click(increase);
    }

    expect(screen.getByText('Up to 20 tickets per order.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Increase quantity' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('says the cart is full, without repeating the cap, once 20 tickets are in the cart', () => {
    const product = createProduct({
      productType: 'kuji',
      inventory: { onHand: 80, reserved: 0, available: 80, lowStockThreshold: 5 },
    });
    act(() => {
      useCartStore.getState().addItem(product, 20);
    });

    renderWithProviders(<ProductActions product={product} />);

    expect(screen.getAllByText('Up to 20 tickets per order.')).toHaveLength(1);
    expect(screen.getByText('Your cart has 20 tickets, the most one order can hold.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Max in Cart' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('shows inline success feedback after adding a product to cart', async () => {
    vi.useFakeTimers();
    renderWithProviders(<ProductActions product={createProduct()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add to Cart' }));

    expect(screen.getByRole('button', { name: 'Added' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(flyProductImageToTargetMock).toHaveBeenCalledWith(expect.objectContaining({
      imageAlt: 'Ichiban Figure',
      imageUrl: 'https://example.com/products/figure-1.jpg',
      sourceElement: expect.any(HTMLButtonElement),
      target: 'cart',
    }));

    completeActionFeedback();

    expect(screen.getByRole('button', { name: 'Add to Cart' })).toHaveAttribute('aria-disabled', 'false');
  });

  it('shows inline success feedback when adding to and removing from wishlist', async () => {
    vi.useFakeTimers();
    renderWithProviders(<ProductActions product={createProduct()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add to Wishlist' }));

    expect(screen.getByRole('button', { name: 'Added' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(useWishlistStore.getState().items).toHaveLength(1);
    expect(flyProductImageToTargetMock).toHaveBeenCalledWith(expect.objectContaining({
      imageAlt: 'Ichiban Figure',
      imageUrl: 'https://example.com/products/figure-1.jpg',
      sourceElement: expect.any(HTMLButtonElement),
      target: 'wishlist',
    }));

    completeActionFeedback();
    flyProductImageToTargetMock.mockClear();

    expect(screen.getByRole('button', { name: 'Remove from Wishlist' })).toHaveAttribute('aria-disabled', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Remove from Wishlist' }));

    expect(useWishlistStore.getState().items).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Removed' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(flyProductImageToTargetMock).not.toHaveBeenCalled();
  });

  it('clears inline cart success feedback after the configured duration', async () => {
    vi.useFakeTimers();
    renderWithProviders(<ProductActions product={createProduct()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add to Cart' }));

    expect(screen.getByRole('button', { name: 'Added' })).toBeInTheDocument();

    completeActionFeedback();

    expect(screen.queryByRole('button', { name: 'Added' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to Cart' })).toBeInTheDocument();
  });

  it('prevents repeat cart actions while inline feedback is active', async () => {
    vi.useFakeTimers();
    renderWithProviders(<ProductActions product={createProduct()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add to Cart' }));
    fireEvent.click(screen.getByRole('button', { name: 'Added' }));

    expect(useCartStore.getState().items[0]?.quantity).toBe(1);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    completeActionFeedback();

    fireEvent.click(screen.getByRole('button', { name: 'Add to Cart' }));

    expect(useCartStore.getState().items[0]?.quantity).toBe(2);
  });

  it('keeps keyboard focus on the button while and after it adds', () => {
    vi.useFakeTimers();
    renderWithProviders(<ProductActions product={createProduct()} />);

    for (const name of ['Add to Cart', 'Add to Wishlist']) {
      const button = screen.getByRole('button', { name });
      button.focus();
      fireEvent.click(button);
      expect(button).toHaveFocus();
      expect(button).toHaveAttribute('aria-disabled', 'true');

      completeActionFeedback();
      expect(button).toHaveFocus();
    }
  });

  it('keeps keyboard focus on a quantity button that reaches its limit', () => {
    renderWithProviders(<ProductActions product={createProduct()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Increase quantity' }));
    const decrease = screen.getByRole('button', { name: 'Decrease quantity' });
    decrease.focus();
    fireEvent.click(decrease);
    fireEvent.click(decrease);

    expect(decrease).toHaveFocus();
    expect(decrease).toHaveAttribute('aria-disabled', 'true');
    expect(within(screen.getByTestId('product-actions')).getByText('1')).toBeInTheDocument();
  });

  it('adds nothing when the cart already holds the most one order can', () => {
    const product = createProduct({ productType: 'kuji' });
    useCartStore.setState({ items: [createCartItem({ product, quantity: 20 })] });
    renderWithProviders(<ProductActions product={product} />);

    const button = screen.getByTestId('add-to-cart');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button);

    expect(useCartStore.getState().items[0]?.quantity).toBe(20);
  });

  it('copies the current product URL when Web Share API is unavailable', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);

    mockNavigatorShare(undefined);
    mockNavigatorClipboard(writeText);
    window.history.replaceState({}, '', '/products/shareable-product');

    renderWithProviders(<ProductActions product={createProduct()} />);

    await expect(userEvent.click(screen.getByRole('button', { name: /share product/i }))).resolves.toBeUndefined();

    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(screen.getByRole('status')).toHaveTextContent('Product link copied');
  });

  it('shows a warning alert when share fallback fails', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('clipboard unavailable'));

    mockNavigatorShare(undefined);
    mockNavigatorClipboard(writeText);
    window.history.replaceState({}, '', '/products/share-error');

    renderWithProviders(<ProductActions product={createProduct()} />);

    await expect(userEvent.click(screen.getByRole('button', { name: /share product/i }))).resolves.toBeUndefined();

    expect(screen.getByRole('status')).toHaveTextContent('Product not shared');
    expect(screen.getByRole('status')).toHaveTextContent('Please copy the URL from your browser.');
  });

  it('stays quiet when the shopper closes the share sheet', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('Share canceled', 'AbortError'));
    const writeText = vi.fn();

    mockNavigatorShare(share);
    mockNavigatorClipboard(writeText);
    renderWithProviders(<ProductActions product={createProduct()} />);

    await userEvent.click(screen.getByRole('button', { name: /share product/i }));

    expect(share).toHaveBeenCalledOnce();
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByText('Product not shared')).not.toBeInTheDocument();
  });

  it('disables the action buttons during their guarded interaction window', async () => {
    vi.useFakeTimers();
    renderWithProviders(<ProductActions product={createProduct()} />);

    const cartButton = screen.getByRole('button', { name: 'Add to Cart' });
    const wishlistButton = screen.getByRole('button', { name: 'Add to Wishlist' });

    fireEvent.click(cartButton);

    expect(cartButton).toHaveAttribute('aria-disabled', 'true');
    expect(wishlistButton).toHaveAttribute('aria-disabled', 'false');
    expect(screen.getByRole('button', { name: 'Increase quantity' })).toHaveAttribute('aria-disabled', 'false');

    completeActionFeedback();

    expect(cartButton).toHaveAttribute('aria-disabled', 'false');

    fireEvent.click(wishlistButton);

    expect(screen.getByRole('button', { name: 'Added' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Add to Cart' })).toHaveAttribute('aria-disabled', 'false');

    completeActionFeedback();

    expect(screen.getByRole('button', { name: 'Remove from Wishlist' })).toHaveAttribute('aria-disabled', 'false');
  });

  it('keeps cart and wishlist state updates immediate when decorative animation fails', () => {
    flyProductImageToTargetMock.mockImplementation(() => {
      throw new Error('animation unavailable');
    });

    renderWithProviders(<ProductActions product={createProduct()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add to Cart' }));

    expect(useCartStore.getState().items).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Add to Wishlist' }));

    expect(useWishlistStore.getState().items).toHaveLength(1);
  });

  it('keeps cart state updates independent from reduced-motion animation behavior', () => {
    flyProductImageToTargetMock.mockImplementation(() => undefined);

    renderWithProviders(<ProductActions product={createProduct()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add to Cart' }));

    expect(useCartStore.getState().items).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Added' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('preserves inline cart validation messaging for unsuccessful adds', async () => {
    renderWithProviders(
      <ProductActions product={createProduct({ id: 'legacy-figure' })} />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Add to Cart' }));

    expect(screen.getByText('This cart item uses an outdated product reference and must be removed before checkout.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Added' })).not.toBeInTheDocument();
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it('points to other products, not the wishlist, when the product is sold out', () => {
    renderWithProviders(
      <ProductActions assurance={<p>Delivery facts</p>} product={createProduct({ variants: soldOutVariants })} />,
    );

    // Nothing to ship, so no delivery promise either.
    expect(screen.queryByText('Delivery facts')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Increase quantity' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('add-to-cart')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sticky-add-to-cart')).not.toBeInTheDocument();
    expect(screen.queryByTestId('wishlist-toggle')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See other products' })).toHaveAttribute('href', '/products');
  });

  it('offers the back-in-stock alert only when the product is sold out', () => {
    const { rerender } = renderWithProviders(
      <ProductActions product={createProduct()} soldOutAlert={<p>Email me</p>} />,
    );
    expect(screen.queryByText('Email me')).not.toBeInTheDocument();

    rerender(<ProductActions product={createProduct({ variants: soldOutVariants })} soldOutAlert={<p>Email me</p>} />);
    expect(screen.getByText('Email me')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See other products' })).toBeInTheDocument();
  });

  it('sends sold-out Kuji shoppers to the other Kuji', () => {
    renderWithProviders(
      <ProductActions
        product={createProduct({
          productType: 'kuji',
          inventory: { onHand: 0, reserved: 0, available: 0, lowStockThreshold: 0 },
        })}
      />,
    );

    expect(screen.getByRole('link', { name: 'See other Ichiban Kuji' })).toHaveAttribute('href', '/products?type=kuji');
    expect(screen.queryByTestId('wishlist-toggle')).not.toBeInTheDocument();
  });

  it('still lets a shopper take a saved product off the wishlist once it sells out', () => {
    const product = createProduct({ variants: soldOutVariants });
    act(() => {
      useWishlistStore.setState({ hasHydrated: true, items: [mapProductToWishlistItem(product)] });
    });
    renderWithProviders(<ProductActions product={product} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove from Wishlist' }));

    expect(useWishlistStore.getState().items).toHaveLength(0);
  });

  it('puts Add to Cart ahead of the wishlist and share actions', () => {
    renderWithProviders(<ProductActions product={createProduct()} />);

    const addToCart = screen.getByRole('button', { name: 'Add to Cart' });
    const wishlist = screen.getByRole('button', { name: 'Add to Wishlist' });
    expect(addToCart.compareDocumentPosition(wishlist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  describe('phone Add to Cart bar', () => {
    let reportIntersection: (isIntersecting: boolean) => void;

    beforeEach(() => {
      vi.stubGlobal('IntersectionObserver', class {
        constructor(callback: IntersectionObserverCallback) {
          reportIntersection = (isIntersecting) => act(() => callback(
            [{ isIntersecting } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          ));
        }

        disconnect() {}
        observe() {}
      });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://localhost:3001');
    });

    it('appears once the in-page button scrolls off, and adds the chosen quantity', () => {
      renderWithProviders(<ProductActions product={createProduct({ priceCents: 2000 })} />);
      expect(screen.queryByTestId('sticky-add-to-cart')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Increase quantity' }));
      reportIntersection(false);
      const bar = within(screen.getByTestId('sticky-add-to-cart'));
      expect(bar.getByRole('button', { name: 'Add to Cart · $40.00' })).toBeEnabled();

      // Both steppers share one quantity.
      fireEvent.click(bar.getByRole('button', { name: 'Increase quantity' }));
      expect(within(screen.getByTestId('product-actions')).getByText('3')).toBeInTheDocument();
      fireEvent.click(bar.getByRole('button', { name: 'Add to Cart · $60.00' }));
      expect(useCartStore.getState().items[0]?.quantity).toBe(3);

      reportIntersection(true);
      expect(screen.queryByTestId('sticky-add-to-cart')).not.toBeInTheDocument();
    });
  });
});
