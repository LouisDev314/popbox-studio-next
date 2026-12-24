import { useState } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosResponse } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductMediaForm } from '@/components/admin/product/product-media-form';
import MutationConfigs from '@/configs/api/mutation-config';
import type { IBaseApiResponse } from '@/interfaces/api-response';
import type { IAdminProductEditor } from '@/interfaces/product';
import { createApiError } from '../api-error';
import { renderWithProviders } from '../test-utils';

const product = {
  id: 'product-1',
  images: [{ id: 'image-1', url: 'https://cdn.example.com/box.jpg', storageKey: 'box.jpg', altText: null, sortOrder: 0 }],
} as unknown as IAdminProductEditor;

function MediaFormHarness() {
  const [current, setCurrent] = useState<IAdminProductEditor | null>(product);
  return current ? <ProductMediaForm product={current} onProductChange={setCurrent} /> : null;
}

describe('ProductMediaForm', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('says why an image could not be uploaded', async () => {
    vi.spyOn(MutationConfigs, 'uploadAdminProductImage').mockRejectedValue(
      createApiError(415, null, 'This image type is not supported.'),
    );
    renderWithProviders(<MediaFormHarness />);

    await userEvent.upload(
      screen.getByLabelText(/Upload product images/),
      new File(['x'], 'photo.png', { type: 'image/png' }),
    );

    expect(await screen.findByText('This image type is not supported.')).toBeInTheDocument();
    expect(screen.queryByText('Uploading...')).not.toBeInTheDocument();
  });

  it('asks before deleting an image and only removes it once the server has', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const deleteImage = vi.spyOn(MutationConfigs, 'deleteAdminProductImage')
      .mockRejectedValueOnce(createApiError(503, null, 'Storage is unavailable.'))
      .mockResolvedValue({ data: {} } as AxiosResponse<IBaseApiResponse<void>>);
    renderWithProviders(<MediaFormHarness />);
    const deleteButton = () => screen.getByRole('button', { name: 'Delete box.jpg' });

    fireEvent.click(deleteButton());
    expect(confirm).toHaveBeenCalledWith('Delete image “box.jpg”? This cannot be undone.');
    expect(deleteImage).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(deleteButton());
    expect(await screen.findByText('Storage is unavailable.')).toBeInTheDocument();
    expect(deleteButton()).toBeEnabled();

    fireEvent.click(deleteButton());
    await waitFor(() => expect(screen.getByText('No images uploaded yet.')).toBeInTheDocument());
    expect(screen.queryByText('Storage is unavailable.')).not.toBeInTheDocument();
  });
});
