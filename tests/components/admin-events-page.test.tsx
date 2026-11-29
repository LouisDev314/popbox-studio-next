import { screen } from '@testing-library/react';
import { AxiosHeaders } from 'axios';
import { afterEach, expect, it, vi } from 'vitest';
import AdminEventsPage from '@/components/admin/events/admin-events-page';
import QueryConfigs from '@/configs/api/query-config';
import { renderWithProviders } from '../test-utils';

afterEach(() => vi.restoreAllMocks());

it('shows the empty state when the events API returns an empty list', async () => {
  vi.spyOn(QueryConfigs, 'fetchAdminEvents').mockResolvedValue({
    data: { status: 'success', code: 200, success: true, message: 'Events retrieved', data: [] },
    status: 200,
    statusText: 'OK',
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

  renderWithProviders(<AdminEventsPage />);

  expect(await screen.findByText('No events found.')).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'New event' })).toBeEnabled();
});
