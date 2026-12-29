import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminLegalEditorPage } from '@/components/admin/legal/admin-legal-editor-page';
import MutationConfigs from '@/configs/api/mutation-config';
import QueryConfigs from '@/configs/api/query-config';
import type { IBaseApiResponse } from '@/interfaces/api-response';
import type { IAdminFaqItem, IAdminLegalDocument } from '@/interfaces/legal';
import { createApiError } from '../api-error';
import { renderWithProviders } from '../test-utils';

const route = vi.hoisted(() => ({ type: 'privacy', push: vi.fn() }));
const toastMocks = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock('next/navigation', () => ({
  useParams: () => ({ type: route.type }),
  useRouter: () => ({ back: vi.fn(), push: route.push }),
}));
vi.mock('sonner', () => ({ toast: toastMocks }));

const timestamps = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
const privacy: IAdminLegalDocument = {
  id: 'legal-1', type: 'privacy', title: 'Privacy', content: 'Current policy.', version: 3, isActive: true, ...timestamps,
};
const faqItem: IAdminFaqItem = {
  id: 'faq-1', question: 'When will it ship?', answer: 'Soon.', category: 'Shipping', sortOrder: 0, isPublished: true, ...timestamps,
};

function response<T>(data: T): AxiosResponse<IBaseApiResponse<T>> {
  return { data: { data } } as AxiosResponse<IBaseApiResponse<T>>;
}

describe('AdminLegalEditorPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    route.type = 'privacy';
    route.push.mockReset();
    toastMocks.error.mockReset();
    toastMocks.success.mockReset();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it('never offers a blank first version when the current one could not be loaded', async () => {
    const fetchDocs = vi.spyOn(QueryConfigs, 'fetchAdminLegalDocs').mockRejectedValue(createApiError(429, null, 'Too many requests.'));
    renderWithProviders(<AdminLegalEditorPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be loaded/);
    expect(screen.queryByRole('button', { name: 'Create and Publish' })).not.toBeInTheDocument();

    fetchDocs.mockResolvedValue(response({ items: [privacy] }));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Content')).toHaveValue('Current policy.');
  });

  it('keeps the edited text and says why it was not published', async () => {
    vi.spyOn(QueryConfigs, 'fetchAdminLegalDocs').mockResolvedValue(response({ items: [privacy] }));
    const update = vi.spyOn(MutationConfigs, 'updateAdminLegalDoc')
      .mockRejectedValueOnce(createApiError(503, null, 'The database is unavailable.'))
      .mockResolvedValue(response(privacy));
    renderWithProviders(<AdminLegalEditorPage />);

    const content = await screen.findByLabelText('Content');
    await userEvent.type(content, ' More.');
    await userEvent.click(screen.getByRole('button', { name: 'Publish New Version' }));
    expect(await screen.findByText('The database is unavailable.')).toBeInTheDocument();
    expect(content).toHaveValue('Current policy. More.');
    expect(route.push).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Publish New Version' }));
    await waitFor(() => expect(route.push).toHaveBeenCalledWith('/admin/legal'));
    expect(update).toHaveBeenCalledTimes(2);
    expect(toastMocks.success).toHaveBeenCalledOnce();
  });

  it('keeps an unsaved FAQ answer when the list cannot be refreshed or another item is opened by mistake', async () => {
    route.type = 'faq';
    const fetchItems = vi.spyOn(QueryConfigs, 'fetchAdminFaqItems').mockResolvedValue(response({
      items: [faqItem, { ...faqItem, id: 'faq-2', question: 'Do you ship abroad?', answer: 'Not yet.', sortOrder: 1 }],
    }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { queryClient } = renderWithProviders(<AdminLegalEditorPage />);

    const [editFirst, editSecond] = await screen.findAllByRole('button', { name: 'Edit' });
    await userEvent.click(editFirst!);
    await waitFor(() => expect(screen.getByLabelText('Question')).toHaveFocus());
    await userEvent.type(screen.getByLabelText('Answer'), ' Really.');

    fetchItems.mockRejectedValue(createApiError(429, null, 'Too many requests.'));
    await act(() => queryClient.refetchQueries());
    expect(screen.getByLabelText('Answer')).toHaveValue('Soon. Really.');

    await userEvent.click(editSecond!);
    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('Answer')).toHaveValue('Soon. Really.');

    confirm.mockReturnValue(true);
    await userEvent.click(editSecond!);
    expect(screen.getByLabelText('Answer')).toHaveValue('Not yet.');
  });

  it('does not ask about unsaved changes once an FAQ item is saved, even while the list is still loading', async () => {
    route.type = 'faq';
    vi.spyOn(QueryConfigs, 'fetchAdminFaqItems')
      .mockResolvedValueOnce(response({
        items: [faqItem, { ...faqItem, id: 'faq-2', question: 'Do you ship abroad?', answer: 'Not yet.', sortOrder: 1 }],
      }))
      .mockReturnValue(new Promise(() => {}));
    vi.spyOn(MutationConfigs, 'updateAdminFaqItem').mockResolvedValue(response({ ...faqItem, answer: 'Soon. Really.' }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderWithProviders(<AdminLegalEditorPage />);

    const [editFirst, editSecond] = await screen.findAllByRole('button', { name: 'Edit' });
    await userEvent.click(editFirst!);
    await waitFor(() => expect(screen.getByLabelText('Question')).toHaveFocus());
    await userEvent.type(screen.getByLabelText('Answer'), ' Really.');
    await userEvent.click(screen.getByRole('button', { name: 'Save FAQ Item' }));
    await waitFor(() => expect(toastMocks.success).toHaveBeenCalledWith('FAQ item saved.'));

    await userEvent.click(editSecond!);
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Answer')).toHaveValue('Not yet.');
  });

  it('says why an FAQ item could not be saved or unpublished', async () => {
    route.type = 'faq';
    vi.spyOn(QueryConfigs, 'fetchAdminFaqItems').mockResolvedValue(response({ items: [faqItem] }));
    vi.spyOn(MutationConfigs, 'updateAdminFaqItem').mockRejectedValue(createApiError(503, null, 'The database is unavailable.'));
    renderWithProviders(<AdminLegalEditorPage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Unpublish' }));
    await waitFor(() => expect(toastMocks.error).toHaveBeenCalledWith('The database is unavailable.'));

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await waitFor(() => expect(screen.getByLabelText('Question')).toHaveFocus());
    await userEvent.type(screen.getByLabelText('Answer'), ' Really.');
    await userEvent.click(screen.getByRole('button', { name: 'Save FAQ Item' }));
    expect(await screen.findByText('The database is unavailable.')).toBeInTheDocument();
    expect(screen.getByLabelText('Answer')).toHaveValue('Soon. Really.');
  });
});
