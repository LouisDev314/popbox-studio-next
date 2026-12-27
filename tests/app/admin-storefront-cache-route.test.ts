import { http, HttpResponse } from 'msw';
import { revalidateTag } from 'next/cache';
import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/admin/storefront-cache/route';
import { server } from '../msw/server';

vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }));

const ADMIN_CHECK_PATH = '/api/v1/admin/settings/store-banner';
const createRequest = () => new NextRequest('http://frontend.test/api/v1/admin/storefront-cache', {
  method: 'POST',
  headers: { Authorization: 'Bearer admin-token' },
});

beforeEach(() => {
  vi.clearAllMocks();
});

it('clears saved store data for an admin', async () => {
  let authorization: string | null = null;
  server.use(http.get(ADMIN_CHECK_PATH, ({ request }) => {
    authorization = request.headers.get('Authorization');
    return HttpResponse.json({ code: 200, success: true, data: {} });
  }));

  expect((await POST(createRequest())).status).toBe(200);
  expect(authorization).toBe('Bearer admin-token');
  // Collection and tag names are saved apart from the products.
  expect(vi.mocked(revalidateTag).mock.calls).toEqual([
    ['storefront-data', { expire: 0 }], ['storefront-collections', { expire: 0 }], ['storefront-tags', { expire: 0 }],
  ]);
});

it('leaves saved store data alone for anyone else', async () => {
  server.use(http.get(ADMIN_CHECK_PATH, () => HttpResponse.json({ code: 403, success: false }, { status: 403 })));

  expect((await POST(createRequest())).status).toBe(403);
  expect(revalidateTag).not.toHaveBeenCalled();
});
