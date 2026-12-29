import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductKujiPrizes } from '@/components/admin/product/product-kuji-prizes';
import type { IAdminProductEditor, IKujiPrize } from '@/interfaces/product';
import { createApiError } from '@/tests/api-error';
import { renderWithProviders } from '@/tests/test-utils';

const mutation = vi.hoisted(() => vi.fn());
const mutationErrors = vi.hoisted(() => [] as Array<((error: unknown) => void) | undefined>);

const prize: IKujiPrize = vi.hoisted(() => ({
  id: '22222222-2222-4222-8222-222222222222',
  prizeCode: 'A',
  prizeTier: 'A',
  name: 'Bathhouse Figure',
  description: null,
  imageUrl: null,
  initialQuantity: 2,
  remainingQuantity: 1,
  sortOrder: 0,
}));

vi.mock('@/hooks/use-customize-query', () => ({
  default: () => ({
    data: { data: { data: [prize] } },
    isPending: false,
    refetch: vi.fn(),
  }),
}));

vi.mock('@/hooks/use-customize-mutation', () => ({
  default: ({ onError }: { onError?: (error: unknown) => void }) => {
    mutationErrors.push(onError);
    return { mutation, isPending: false };
  },
}));

const product: IAdminProductEditor = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Kuji Box',
  slug: 'kuji-box',
  description: null,
  productType: 'kuji',
  status: 'active',
  priceCents: 1200,
  currency: 'CAD',
  sku: null,
  collections: [],
  collectionIds: [],
  inventory: null,
  tags: [],
  tagIds: [],
  images: [],
  kujiPrizes: [prize],
  variants: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('ProductKujiPrizes', () => {
  beforeEach(() => {
    mutation.mockReset();
    mutationErrors.length = 0;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('always shows row actions so touch devices can edit and delete prizes', () => {
    renderWithProviders(<ProductKujiPrizes product={product} />);

    expect(screen.getByRole('button', { name: 'Edit prize A' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Delete prize A' })).toBeVisible();
  });

  it('says in plain words that a prize order was not saved', () => {
    renderWithProviders(<ProductKujiPrizes product={product} />);

    // Saving the order is the last of the component's requests.
    act(() => mutationErrors.at(-1)?.(createApiError(503, null, 'Request failed with status code 503')));

    expect(screen.getByText('Failed to save prize order.')).toBeInTheDocument();
  });

  it('does not delete a prize when the confirmation is cancelled', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderWithProviders(<ProductKujiPrizes product={product} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete prize A' }));

    expect(confirmSpy).toHaveBeenCalledWith(
      'Delete prize A “Bathhouse Figure”? This cannot be undone.',
    );
    expect(mutation).not.toHaveBeenCalled();
  });

  it('deletes a prize after the confirmation is accepted', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderWithProviders(<ProductKujiPrizes product={product} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete prize A' }));

    expect(mutation).toHaveBeenCalledWith({
      productId: product.id,
      prizeId: prize.id,
    });
  });

  it.each([
    'Prize Code',
    'Prize Tier',
    'Prize Name',
    'Initial Qty',
    'Description',
    'Prize Image File',
    'Remaining Qty',
    'Sort Order',
  ])('focuses the %s field from its label', async (label) => {
    renderWithProviders(<ProductKujiPrizes product={product} />);

    await userEvent.click(screen.getByText(label, { ignore: 'th' }));

    expect(screen.getByLabelText(label)).toHaveFocus();
  });

  it('describes each invalid field with its own message', () => {
    renderWithProviders(<ProductKujiPrizes product={product} />);
    const code = screen.getByLabelText<HTMLInputElement>('Prize Code');

    expect(code).toHaveAttribute('aria-invalid', 'false');
    expect(code).toHaveAccessibleDescription('Unique per product, e.g. A1, A2, B1, LO.');

    for (const label of ['Initial Qty', 'Remaining Qty', 'Sort Order']) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: '' } });
    }
    fireEvent.submit(code.form!);

    for (const [label, description] of [
      ['Prize Code', 'Unique per product, e.g. A1, A2, B1, LO. Prize code is required.'],
      ['Prize Tier', 'Prize tier is required.'],
      ['Prize Name', 'Prize name is required.'],
      ['Initial Qty', 'Initial quantity is required.'],
      ['Remaining Qty', 'Remaining quantity is required.'],
      ['Sort Order', 'Sort order is required.'],
    ]) {
      expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByLabelText(label)).toHaveAccessibleDescription(description);
    }
    expect(mutation).not.toHaveBeenCalled();
  });
});
