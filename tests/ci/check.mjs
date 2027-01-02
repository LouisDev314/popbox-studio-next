import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';

// CI validates prerendering against a local fixture, independent of backend uptime.
// Production builds still use the configured backend and preserve ISR error handling.
const character = { id: 'character', slug: 'kuromi', name: 'Kuromi', tagType: 'character', productCount: 2 };
const plushSlug = 'sanrio-baby-plush-mascot-keychain';
const kuromiSlug = 'kuji-my-melody-kuromi-sweet-afternoon-tea';
const fixtures = new Map([
  ['/api/v1/home', { featured: [], trendingNow: [], allProductsPreview: [] }],
  ['/api/v1/home/photos', {
    images: [{ slug: plushSlug, url: '/store-logo.png' }],
    prizes: [{ slug: kuromiSlug, prizeCode: 'B', url: '/kuji-prizes-abc.webp' }],
  }],
  ['/api/v1/collections', [{ id: 'category', slug: 'plush', name: 'Plush', description: null, isActive: true, sortOrder: 0 }]],
  ['/api/v1/tags', [character]],
  ['/api/v1/tags/facets', [character]],
  ['/api/v1/products', { items: [], nextCursor: null }],
  ['/api/v1/legal/faq', { items: [] }],
  ['/api/v1/settings/store-banner', { enabled: false, items: [] }],
  // On, so the build also covers the email sign-up forms.
  ['/api/v1/settings/email-alerts', { enabled: true }],
  ['/api/v1/settings/shipping', {
    flatShippingCents: 1599,
    calgaryFreeShippingThresholdCents: 7700,
    albertaFreeShippingThresholdCents: 8800,
    freeShippingThresholdCents: 14900,
    currency: 'CAD',
  }],
]);
const unexpectedRequests = new Set();
const photoBatches = [];
const origin = createServer((request, response) => {
  const { pathname: path, searchParams } = new URL(request.url, 'http://localhost');
  if (path === '/api/v1/home/photos') photoBatches.push(searchParams.get('slugs'));
  const known = request.method === 'GET' && fixtures.has(path);
  if (!known) unexpectedRequests.add(`${request.method} ${path}`);
  const status = known ? 200 : 404;
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({
    status: known ? 'success' : 'error',
    code: status,
    success: known,
    data: known ? fixtures.get(path) : null,
  }));
});

try {
  assert.ok(process.env.npm_execpath, 'Run with pnpm check:ci');
  await new Promise((resolve, reject) => {
    origin.once('error', reject);
    origin.listen(0, '127.0.0.1', resolve);
  });
  const apiUrl = `http://127.0.0.1:${origin.address().port}`;
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [process.env.npm_execpath, 'check'], {
      stdio: 'inherit',
      env: {
        ...process.env,
        NEXT_PUBLIC_API_BASE_URL: apiUrl,
        NEXT_PUBLIC_IS_SITE_OPEN: 'true',
      },
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`pnpm check failed (${signal ?? code})`));
    });
  });
  assert.equal(unexpectedRequests.size, 0, `Missing CI fixtures: ${[...unexpectedRequests].join(', ')}`);
  assert.deepEqual(photoBatches, [[plushSlug, kuromiSlug].sort().join(',')], 'Both homepage sections must share one photo request');
} finally {
  origin.closeAllConnections();
  await new Promise((resolve) => origin.close(resolve));
}
