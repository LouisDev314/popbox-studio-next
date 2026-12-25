import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EditKujiPrizeModal } from '@/components/admin/product/edit-kuji-prize-modal';
import type { IKujiPrize } from '@/interfaces/product';
import { renderWithProviders } from '../test-utils';

const prize: IKujiPrize = {
  id: 'prize-1',
  prizeCode: 'A1',
  prizeTier: 'A',
  name: 'Dreamy Plush',
  description: null,
  imageUrl: null,
  initialQuantity: 50,
  remainingQuantity: 40,
  sortOrder: 0,
};

describe('EditKujiPrizeModal', () => {
  it('is named by its visible heading', () => {
    renderWithProviders(
      <EditKujiPrizeModal
        open
        prize={prize}
        prizes={[prize]}
        productId="product-1"
        onOpenChange={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    const heading = screen.getByRole('heading', { name: /^Edit A1/ });
    expect(screen.getByRole('dialog')).toHaveAccessibleName(heading.textContent!);
    expect(screen.getAllByRole('heading')).toEqual([heading]);
  });

  it('stays open when a pop-up is tapped, and closes on the backdrop', async () => {
    const onOpenChange = vi.fn();
    renderWithProviders(
      <>
        <ol data-sonner-toaster><li>Remaining changed</li></ol>
        <p>Backdrop</p>
        <EditKujiPrizeModal
          open
          prize={prize}
          prizes={[prize]}
          productId="product-1"
          onOpenChange={onOpenChange}
          onNotify={vi.fn()}
        />
      </>,
    );
    await screen.findByRole('dialog');
    // Radix starts listening for outside taps one tick after the dialog opens.
    await new Promise((resolve) => { setTimeout(resolve, 0); });

    fireEvent.pointerDown(screen.getByText('Remaining changed'));
    expect(onOpenChange).not.toHaveBeenCalled();

    fireEvent.pointerDown(screen.getByText('Backdrop'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
