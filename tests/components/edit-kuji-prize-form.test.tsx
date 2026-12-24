import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditKujiPrizeForm } from '@/components/admin/product/edit-kuji-prize-form';
import MutationConfigs from '@/configs/api/mutation-config';
import type { IKujiPrize } from '@/interfaces/product';
import { createApiError } from '../api-error';
import { renderWithProviders } from '../test-utils';

const toastWarning = vi.hoisted(() => vi.fn());

vi.mock('sonner', () => ({ toast: { warning: toastWarning } }));

const prize: IKujiPrize = {
  id: 'prize-1',
  prizeCode: 'A1',
  prizeTier: 'A',
  name: 'Dreamy Plush',
  description: null,
  imageUrl: null,
  initialQuantity: 50,
  remainingQuantity: 40,
  sortOrder: 7,
};

function renderForm() {
  renderWithProviders(
    <EditKujiPrizeForm
      productId="product-1"
      prize={prize}
      prizes={[prize]}
      onCancel={vi.fn()}
      onNotify={vi.fn()}
      onSuccess={vi.fn()}
    />,
  );
}

describe('EditKujiPrizeForm', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the drawn-down quantity instead of overwriting it', async () => {
    const update = vi.spyOn(MutationConfigs, 'updateAdminProductKujiPrize').mockRejectedValue(
      createApiError(409, 'KUJI_PRIZE_QUANTITY_CHANGED', 'Quantity changed.', { remainingQuantity: 38 }),
    );
    renderForm();
    const remaining = screen.getByDisplayValue('40');

    await userEvent.clear(remaining);
    await userEvent.type(remaining, '45');
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(await screen.findByText(/Remaining changed from 40 to 38 while you were editing, so your 45 was not saved/)).toBeInTheDocument();
    expect(update.mock.calls[0]?.[0].data).toEqual({ remainingQuantity: 45, expectedRemainingQuantity: 40 });
    expect(toastWarning).toHaveBeenCalledWith('Remaining changed from 40 to 38', expect.objectContaining({
      description: 'Your 45 was not saved. Check Remaining Quantity, then save again.',
    }));
    expect(remaining).toHaveValue(38);

    await userEvent.clear(remaining);
    await userEvent.type(remaining, '44');
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(update.mock.calls[1]?.[0].data).toEqual({ remainingQuantity: 44, expectedRemainingQuantity: 38 });
  });

  it('points at the prize code when another prize already uses it', async () => {
    vi.spyOn(MutationConfigs, 'updateAdminProductKujiPrize').mockRejectedValue(
      createApiError(409, 'KUJI_PRIZE_CODE_EXISTS', 'Prize code already exists.'),
    );
    renderForm();

    const code = screen.getByDisplayValue('A1');
    await userEvent.clear(code);
    await userEvent.type(code, 'B1');
    await userEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(await screen.findByText(/A prize with this code already exists/)).toBeInTheDocument();
    expect(code).toHaveValue('B1');
  });
});
