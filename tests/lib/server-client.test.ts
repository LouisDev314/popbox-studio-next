import { inspect } from 'node:util';
import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { server } from '../msw/server';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each([
  ['the shared secret', 'gateway-secret', 'gateway-secret'],
  ['nothing extra when no secret is configured', '', null],
])('sends the backend %s', async (_what, configured, sent) => {
  vi.stubEnv('STOREFRONT_PROXY_SECRET', configured);
  server.use(http.get('/api/v1/tags', ({ request }) => HttpResponse.json(request.headers.get('X-Storefront-Proxy-Secret'))));

  const { serverApiClient } = await import('@/lib/api/server-client');

  expect((await serverApiClient.get('/api/v1/tags')).data).toBe(sent);
});

it('keeps the secret out of an error that ends up in the server log', async () => {
  vi.stubEnv('STOREFRONT_PROXY_SECRET', 'gateway-secret');
  server.use(http.get('/api/v1/tags', () => HttpResponse.json({ message: 'Try later' }, { status: 503 })));

  const { serverApiClient } = await import('@/lib/api/server-client');
  const error = await serverApiClient.get('/api/v1/tags').catch((reason: unknown) => reason);

  expect(error).toMatchObject({ isAxiosError: true, response: { status: 503, data: { message: 'Try later' } } });
  expect(inspect(error, { depth: null, showHidden: true })).not.toContain('gateway-secret');
  expect(JSON.stringify(error)).not.toContain('gateway-secret');
});
