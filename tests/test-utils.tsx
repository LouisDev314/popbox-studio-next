import { type ReactElement, type ReactNode } from 'react';
import { render } from '@testing-library/react';
import {
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { StorefrontAlertProvider } from '@/components/storefront/storefront-alert-provider';
import { useCartStore } from '@/hooks/use-cart';
import { useCheckoutUiStore } from '@/hooks/use-checkout-ui';
import { useWishlistStore } from '@/hooks/use-wishlist';
import { CART_STORAGE_KEY } from '@/utils/cart-storage';
import { WISHLIST_STORAGE_KEY } from '@/utils/wishlist';

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      mutations: {
        retry: false,
      },
      queries: {
        retry: false,
      },
    },
  });
}

export function renderWithProviders(ui: ReactElement) {
  const queryClient = createTestQueryClient();

  // As a wrapper, the providers also stay in place for `rerender`.
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <StorefrontAlertProvider>{children}</StorefrontAlertProvider>
    </QueryClientProvider>
  );

  return { ...render(ui, { wrapper }), queryClient };
}

export function resetStores() {
  useCartStore.setState({
    hasHydrated: true,
    invalidItems: [],
    items: [],
    migrationNotice: null,
  });
  useCheckoutUiStore.setState({
    checkoutErrorMessage: null,
    checkoutSuccessCleanupSessionId: null,
    checkoutDialog: null,
    isCheckingOut: false,
  });
  useWishlistStore.setState({
    hasHydrated: true,
    items: [],
  });
  window.localStorage.removeItem(CART_STORAGE_KEY);
  window.localStorage.removeItem(WISHLIST_STORAGE_KEY);
}
