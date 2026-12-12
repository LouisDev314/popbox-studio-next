import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductKujiPrizes } from '@/components/admin/product/product-kuji-prizes';
import type { IAdminProductEditor, IKujiPrize } from '@/interfaces/product';
import { renderWithProviders } from '@/tests/test-utils';

const mutation = vi.hoisted(() => vi.fn());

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
  default: () => ({
    mutation,
    isPending: false,
  }),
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
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('always shows row actions so touch devices can edit and delete prizes', () => {
    renderWithProviders(<ProductKujiPrizes product={product} />);

    expect(screen.getByRole('button', { name: 'Edit prize A' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Delete prize A' })).toBeVisible();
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
});
