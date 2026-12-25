import { http, HttpResponse } from 'msw';
import { revalidatePath } from 'next/cache';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PUT } from '@/app/api/v1/admin/collections/featured/order/route';
import { server } from '../msw/server';

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

const FEATURED_ORDER_PATH = '/api/v1/admin/collections/featured/order';

const createRequest = (body?: unknown) => new NextRequest(`http://frontend.test${FEATURED_ORDER_PATH}`, {
  method: body ? 'PUT' : 'GET',
  headers: { Authorization: 'Bearer admin-token', 'Content-Type': 'application/json' },
  body: body ? JSON.stringify(body) : undefined,
});

describe('Featured order route handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('proxies authenticated GET requests to the backend', async () => {
    server.use(http.get(FEATURED_ORDER_PATH, ({ request }) => HttpResponse.json({
      authorization: request.headers.get('Authorization'),
    })));

    const response = await GET(createRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ authorization: 'Bearer admin-token' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('revalidates storefront paths only after a successful PUT', async () => {
    const body = { productIds: ['00000000-0000-4000-8000-000000000001'] };
    server.use(http.put(FEATURED_ORDER_PATH, async ({ request }) => HttpResponse.json({
      authorization: request.headers.get('Authorization'),
      body: await request.json(),
    })));

    const response = await PUT(createRequest(body));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ authorization: 'Bearer admin-token', body });
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([['/'], ['/collections/featured']]);
  });

  it('preserves an upstream membership conflict and does not revalidate', async () => {
    const upstreamBody = {
      code: 409,
      success: false,
      message: 'Featured membership changed',
      errors: { code: 'FEATURED_MEMBERSHIP_CHANGED' },
    };
    server.use(http.put(FEATURED_ORDER_PATH, () => HttpResponse.json(upstreamBody, { status: 409 })));

    const response = await PUT(createRequest({ productIds: [] }));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual(upstreamBody);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
