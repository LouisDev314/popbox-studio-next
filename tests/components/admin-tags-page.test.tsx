import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminTagsPageClient from '@/components/admin/tags/admin-tags-page';
import MutationConfigs from '@/configs/api/mutation-config';
import QueryConfigs from '@/configs/api/query-config';
import type { IBaseApiResponse } from '@/interfaces/api-response';
import type { ITag } from '@/interfaces/product';
import { createApiError } from '../api-error';
import { renderWithProviders } from '../test-utils';

const tag: ITag = { id: 'tag-audit', name: 'Audit Series', slug: 'audit-series', tagType: 'series' };

function response<T>(data: T): AxiosResponse<IBaseApiResponse<T>> {
  return { data: { data } } as AxiosResponse<IBaseApiResponse<T>>;
}

describe('AdminTagsPageClient', () => {
  beforeEach(() => {
    vi.spyOn(QueryConfigs, 'fetchAdminTags').mockResolvedValue(response([tag]));
  });

  it('names the create dialog and submits the labeled fields for backend slug generation', async () => {
    const create = vi.spyOn(MutationConfigs, 'createAdminTag').mockResolvedValue(response(tag));
    const user = userEvent.setup();
    renderWithProviders(<AdminTagsPageClient />);

    await user.click(screen.getByRole('button', { name: 'New Tag' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Create Tag' }));
    await user.selectOptions(dialog.getByRole('combobox', { name: 'Tag Type' }), 'series');
    await user.type(dialog.getByRole('textbox', { name: 'Name' }), 'Audit Series');
    await user.type(dialog.getByRole('textbox', { name: 'Description (optional)' }), ' Plush and kuji. ');
    expect(dialog.getAllByRole('textbox')).toHaveLength(2);
    await user.click(dialog.getByRole('button', { name: 'Save Tag' }));

    await waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(create.mock.calls[0]?.[0]).toEqual({
      name: 'Audit Series', tagType: 'series', description: 'Plush and kuji.',
    });
  });

  it('names the edit dialog and submits the changed name and tag type', async () => {
    const update = vi.spyOn(MutationConfigs, 'updateAdminTag').mockResolvedValue(response(tag));
    const user = userEvent.setup();
    renderWithProviders(<AdminTagsPageClient />);

    const row = await screen.findByRole('row', { name: /Audit Series/ });
    await user.click(within(row).getByRole('button', { name: 'Edit' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit Tag' }));
    const name = dialog.getByRole('textbox', { name: 'Name' });
    expect(name).toHaveValue('Audit Series');
    await user.clear(name);
    await user.type(name, 'Audit Category');
    await user.selectOptions(dialog.getByRole('combobox', { name: 'Tag Type' }), 'category');
    await user.click(dialog.getByRole('button', { name: 'Save Tag' }));

    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    expect(update.mock.calls[0]?.[0]).toEqual({
      id: tag.id, data: { name: 'Audit Category', tagType: 'category', description: null },
    });
  });

  it('keeps the saved description when only the name changes', async () => {
    vi.mocked(QueryConfigs.fetchAdminTags).mockResolvedValue(response([{ ...tag, description: 'Saved intro.' }]));
    const update = vi.spyOn(MutationConfigs, 'updateAdminTag').mockResolvedValue(response(tag));
    const user = userEvent.setup();
    renderWithProviders(<AdminTagsPageClient />);

    await user.click(within(await screen.findByRole('row', { name: /Audit Series/ })).getByRole('button', { name: 'Edit' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit Tag' }));
    await user.type(dialog.getByRole('textbox', { name: 'Name' }), ' 2');
    await user.click(dialog.getByRole('button', { name: 'Save Tag' }));

    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    expect(update.mock.calls[0]?.[0].data).toEqual({ name: 'Audit Series 2', tagType: 'series', description: 'Saved intro.' });
  });

  it('says the tags could not be loaded instead of showing an empty list', async () => {
    vi.mocked(QueryConfigs.fetchAdminTags).mockRejectedValue(createApiError(429, null, 'Too many requests.'));
    renderWithProviders(<AdminTagsPageClient />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Your tags could not be loaded.');
    expect(screen.queryByText(/no tags/i)).not.toBeInTheDocument();

    vi.mocked(QueryConfigs.fetchAdminTags).mockResolvedValue(response([tag]));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('row', { name: /Audit Series/ })).toBeInTheDocument();
  });

  it('keeps the dialog and the typed name when a save fails', async () => {
    vi.spyOn(MutationConfigs, 'createAdminTag').mockRejectedValue(
      createApiError(409, null, 'A tag with this name already exists.'),
    );
    const user = userEvent.setup();
    renderWithProviders(<AdminTagsPageClient />);

    await user.click(screen.getByRole('button', { name: 'New Tag' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Create Tag' }));
    await user.selectOptions(dialog.getByRole('combobox', { name: 'Tag Type' }), 'series');
    await user.type(dialog.getByRole('textbox', { name: 'Name' }), 'Audit Series');
    await user.click(dialog.getByRole('button', { name: 'Save Tag' }));

    expect(await dialog.findByText('A tag with this name already exists.')).toBeInTheDocument();
    expect(dialog.getByRole('textbox', { name: 'Name' })).toHaveValue('Audit Series');
  });
});
