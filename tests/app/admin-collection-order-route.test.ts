import { http, HttpResponse } from 'msw';
import { revalidatePath, revalidateTag } from 'next/cache';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PATCH } from '@/app/api/v1/admin/collections/reorder/route';
import { server } from '../msw/server';

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

const REORDER_PATH = '/api/v1/admin/collections/reorder';

const createRequest = (body: unknown) => new NextRequest(`http://frontend.test${REORDER_PATH}`, {
  method: 'PATCH',
  headers: { Authorization: 'Bearer admin-token', 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

describe('Collection order route handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('proxies the authenticated PATCH and revalidates the storefront layout', async () => {
    const body = { collectionIds: ['00000000-0000-4000-8000-000000000001'] };
    server.use(http.patch(REORDER_PATH, async ({ request }) => HttpResponse.json({
      authorization: request.headers.get('Authorization'),
      body: await request.json(),
    })));

    const response = await PATCH(createRequest(body));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ authorization: 'Bearer admin-token', body });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
    expect(revalidateTag).toHaveBeenCalledWith('storefront-collections', { expire: 0 });
  });

  it('preserves an upstream membership conflict without revalidating', async () => {
    const upstreamBody = {
      code: 409,
      success: false,
      message: 'Collection membership changed',
      errors: { code: 'COLLECTION_MEMBERSHIP_CHANGED' },
    };
    server.use(http.patch(REORDER_PATH, () => HttpResponse.json(upstreamBody, { status: 409 })));

    const response = await PATCH(createRequest({ collectionIds: [] }));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual(upstreamBody);
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('answers 502 when the backend cannot be reached', async () => {
    server.use(http.patch(REORDER_PATH, () => HttpResponse.error()));

    const response = await PATCH(createRequest({ collectionIds: [] }));

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ code: 502, success: false });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
