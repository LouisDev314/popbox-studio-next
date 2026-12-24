import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductVariantsForm } from '@/components/admin/product/product-variants-form';
import type { IAdminProductEditor } from '@/interfaces/product';
import { StorefrontAlertProvider } from '@/components/storefront/storefront-alert-provider';
import MutationConfigs from '@/configs/api/mutation-config';
import { createApiError } from '@/tests/api-error';
import { renderWithProviders } from '@/tests/test-utils';

const mutation = vi.hoisted(() => vi.fn());
const toastMocks = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn() }));

vi.mock('sonner', () => ({ toast: toastMocks }));

const mutationAsync = vi.hoisted(() => vi.fn());

const mutationConfigs = vi.hoisted(() => new Map<unknown, { onError?: (error: unknown) => void }>());

vi.mock('@/hooks/use-customize-mutation', () => ({
  default: (config: { mutationFn: unknown; onError?: (error: unknown) => void }) => {
    mutationConfigs.set(config.mutationFn, config);
    return { mutation, mutationAsync, isPending: false };
  },
}));

const product: IAdminProductEditor = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Variant Figure',
  slug: 'variant-figure',
  description: null,
  productType: 'standard',
  status: 'active',
  priceCents: 2499,
  currency: 'CAD',
  sku: null,
  collections: [],
  collectionIds: [],
  inventory: null,
  tags: [],
  tagIds: [],
  images: [],
  kujiPrizes: [],
  variants: [{
    id: '33333333-3333-4333-8333-333333333333',
    productId: '11111111-1111-4111-8111-111111111111',
    name: 'Default',
    sku: 'FIG-DEFAULT',
    priceCents: 2499,
    isActive: true,
    isDefault: true,
    sortOrder: 0,
    inventory: {
      onHand: 5,
      reserved: 1,
      available: 4,
      lowStockThreshold: 1,
    },
  }],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('ProductVariantsForm', () => {
  beforeEach(() => {
    mutation.mockReset();
    mutationAsync.mockReset();
  });

  it('protects the only default variant and creates an unsaved named variant atomically with inventory', () => {
    renderWithProviders(<ProductVariantsForm product={product} />);

    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Add variant' }).at(-1)!);
    const addVariantForm = within(screen.getByRole('region', { name: 'Unsaved variant' }));

    expect(addVariantForm.getByLabelText('Price (CAD)')).toHaveAccessibleDescription(
      'Customer purchase price.',
    );
    expect(addVariantForm.getByLabelText('On Hand Inventory')).toHaveAccessibleDescription(
      'Physical units currently in stock.',
    );
    expect(addVariantForm.getByLabelText('Low Stock Threshold')).toHaveAccessibleDescription(
      'Warning shown when inventory falls below this value.',
    );
    expect(addVariantForm.getByRole('checkbox', { name: 'Active' })).toBeChecked();
    fireEvent.change(addVariantForm.getByLabelText('Variant Name'), {
      target: { value: 'Blue' },
    });
    fireEvent.change(addVariantForm.getByLabelText('SKU (Optional)'), {
      target: { value: 'FIG-BLUE' },
    });
    fireEvent.change(addVariantForm.getByLabelText('Price (CAD)'), {
      target: { value: '34.99' },
    });
    fireEvent.change(addVariantForm.getByLabelText('On Hand Inventory'), {
      target: { value: '8' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add variant' }).at(-1)!);

    expect(mutation).toHaveBeenCalledWith({
      productId: product.id,
      data: {
        name: 'Blue',
        sku: 'FIG-BLUE',
        priceCents: 3499,
        isActive: true,
        sortOrder: 1,
        inventory: {
          onHand: 8,
          lowStockThreshold: 0,
        },
      },
    });
  });

  it('rejects duplicate names using trimmed case-insensitive comparison', () => {
    renderWithProviders(<ProductVariantsForm product={product} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Add variant' }).at(-1)!);
    fireEvent.change(screen.getByLabelText('Variant Name'), {
      target: { value: ' default ' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add variant' }).at(-1)!);

    expect(screen.getByText('Variant names must be unique for this product.'))
      .toBeVisible();
    expect(mutation).not.toHaveBeenCalled();
  });

  it('saves a new threshold without sending the stock number on screen', () => {
    renderWithProviders(<ProductVariantsForm product={product} />);
    const save = screen.getByRole('button', { name: 'Save inventory' });
    expect(save).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Low-stock threshold'), { target: { value: '3' } });
    fireEvent.click(save);

    expect(mutation).toHaveBeenCalledWith(expect.objectContaining({ data: { lowStockThreshold: 3 } }));
  });

  it('sends the stock number it started from and shows the current one after a conflict', () => {
    renderWithProviders(<ProductVariantsForm product={product} />);
    const onHand = screen.getByLabelText('On hand');

    fireEvent.change(onHand, { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save inventory' }));
    expect(mutation).toHaveBeenLastCalledWith(expect.objectContaining({ data: { onHand: 9, expectedOnHand: 5 } }));

    act(() => mutationConfigs.get(MutationConfigs.updateAdminProductVariantInventory)?.onError?.(
      createApiError(409, 'PRODUCT_VARIANT_STOCK_CHANGED', 'Stock changed.', { onHand: 2, reserved: 0 }),
    ));
    expect(screen.getByText(/Stock changed from 5 to 2 while you were editing, so your 9 was not saved/)).toBeVisible();
    expect(toastMocks.warning).toHaveBeenCalledWith('Stock changed from 5 to 2', expect.objectContaining({
      description: 'Your 9 was not saved. Check On hand, then save again.',
    }));
    expect(onHand).toHaveValue('2');

    fireEvent.change(onHand, { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save inventory' }));
    expect(mutation).toHaveBeenLastCalledWith(expect.objectContaining({ data: { onHand: 6, expectedOnHand: 2 } }));
  });

  it('shows new sales from the server without losing an unsaved threshold', () => {
    const { queryClient, rerender } = renderWithProviders(<ProductVariantsForm product={product} />);
    fireEvent.change(screen.getByLabelText('Low-stock threshold'), { target: { value: '3' } });

    const variant = product.variants![0]!;
    const sold = { ...variant, inventory: { ...variant.inventory, onHand: 2, available: 1 } };
    rerender(
      <QueryClientProvider client={queryClient}>
        <StorefrontAlertProvider>
          <ProductVariantsForm product={{ ...product, variants: [sold] }} />
        </StorefrontAlertProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByLabelText('On hand')).toHaveValue('2');
    expect(screen.getByLabelText('Low-stock threshold')).toHaveValue('3');
  });

  it.each(['', '0', '0.00'])('does not save a variant with the price "%s"', (price) => {
    renderWithProviders(<ProductVariantsForm product={product} />);

    fireEvent.change(screen.getByLabelText(/^price/i), { target: { value: price } });
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));

    expect(screen.getByText('Enter a price of at least $0.01.')).toBeVisible();
    expect(mutation).not.toHaveBeenCalled();
  });
});
