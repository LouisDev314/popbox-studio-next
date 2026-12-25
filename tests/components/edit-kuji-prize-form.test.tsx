import { fireEvent, screen, waitFor } from '@testing-library/react';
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

function renderForm(editedPrize = prize) {
  renderWithProviders(
    <EditKujiPrizeForm
      productId="product-1"
      prize={editedPrize}
      prizes={[editedPrize]}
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

  it.each([
    'Prize Code',
    'Prize Tier',
    'Prize Name',
    'Description',
    'Replace Image File',
    'Image URL',
    'Initial Quantity',
    'Remaining Quantity',
    'Sort Order',
  ])('focuses the %s field from its label', async (label) => {
    renderForm();

    await userEvent.click(screen.getByText(label));

    expect(screen.getByLabelText(label)).toHaveFocus();
  });

  it('describes each invalid field with its own message', () => {
    renderForm({ ...prize, prizeTier: 'ZZ' });
    const code = screen.getByLabelText<HTMLInputElement>('Prize Code');

    expect(screen.getByLabelText('Prize Tier')).toHaveAccessibleDescription('Choose a valid tier before saving this prize.');
    expect(screen.getByLabelText('Replace Image File')).toHaveAccessibleDescription(/^Leave blank to keep the current image URL/);

    for (const label of ['Prize Code', 'Prize Name', 'Initial Quantity', 'Remaining Quantity', 'Sort Order']) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: '' } });
    }
    fireEvent.change(screen.getByLabelText('Image URL'), { target: { value: 'nope' } });
    fireEvent.submit(code.form!);

    for (const [label, description] of [
      ['Prize Code', 'Unique per product, e.g. A1, A2, B1, LO. Prize code is required.'],
      ['Prize Tier', 'Choose a valid tier before saving this prize. Prize tier is required.'],
      ['Prize Name', 'Prize name is required.'],
      ['Image URL', 'Enter a valid URL.'],
      ['Initial Quantity', 'Initial quantity is required.'],
      ['Remaining Quantity', 'Remaining quantity is required.'],
      ['Sort Order', 'Sort order is required.'],
    ]) {
      expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByLabelText(label)).toHaveAccessibleDescription(description);
    }
  });

  it('keeps a long image URL from widening the fields past the dialog on phones', () => {
    renderForm();

    expect(screen.getByLabelText('Prize Code').closest('.grid')).toHaveClass('grid-cols-1', 'sm:grid-cols-2');
  });

  it('does not mark the current image heading as a field label', () => {
    renderForm();

    expect(screen.getByText('Current Image')).toBeVisible();
    expect(screen.queryByText('Current Image', { selector: 'label' })).not.toBeInTheDocument();
  });
});
