import { describe, expect, it, vi } from 'vitest';
import { checkSignIn } from '../production/cloudflare-smoke.mjs';

const commit = 'a'.repeat(40);
const clientId = 'fixture.apps.googleusercontent.com';
const jsPath = '/_next/static/chunks/google.js';
const cssPath = '/_next/static/chunks/store.css';

type FixtureOptions = {
  servedCommit?: string;
  stylesheet?: { status?: number; contentType?: string };
  includeStylesheet?: boolean;
  includeClientId?: boolean;
};

function fixture({
  servedCommit = commit,
  stylesheet,
  includeStylesheet = true,
  includeClientId = true,
}: FixtureOptions = {}) {
  const assets = {
    '/account/sign-in': {
      status: 200,
      headers: { 'cache-control': 'private, no-store' },
      data: `<html data-popbox-build="${servedCommit}"><h1>Sign in to your account</h1>
        <script src="${jsPath}" async></script>
        ${includeStylesheet ? `<link rel="stylesheet" href="${cssPath}"/>` : ''}
        </html>`,
    },
    [jsPath]: {
      status: 200,
      headers: { 'content-type': 'application/javascript' },
      data: includeClientId ? clientId : 'missing client ID',
    },
    [cssPath]: {
      status: stylesheet?.status ?? 200,
      headers: { 'content-type': stylesheet?.contentType ?? 'text/css; charset=utf-8' },
      data: 'body { margin: 0; }',
    },
  };
  return { get: vi.fn(async (path: keyof typeof assets) => assets[path]) };
}

describe('Cloudflare production sign-in smoke', () => {
  it('rejects a stale release even when it contains the same Google client ID', async () => {
    const client = fixture({ servedCommit: 'b'.repeat(40) });

    await expect(checkSignIn(client, { clientId, commit })).resolves.toContain('expected build commit');
    expect(client.get).toHaveBeenCalledExactlyOnceWith('/account/sign-in');
  });

  it.each([
    { status: 404, contentType: 'text/css' },
    { status: 200, contentType: 'text/html' },
  ])('rejects a broken stylesheet with status $status and content type $contentType', async (stylesheet) => {
    await expect(checkSignIn(fixture({ stylesheet }), { clientId, commit })).resolves.toContain('asset');
  });

  it('requires stylesheet references and the configured browser credential', async () => {
    await expect(checkSignIn(fixture({ includeStylesheet: false }), { clientId, commit })).resolves.toContain('CSS');
    await expect(checkSignIn(fixture({ includeClientId: false }), { clientId, commit })).resolves.toContain('client ID');
  });

  it('passes the intended build with the correct Google ID and both compiled asset types', async () => {
    const client = fixture();

    await expect(checkSignIn(client, { clientId, commit })).resolves.toBeNull();
    expect(client.get).toHaveBeenCalledWith(jsPath);
    expect(client.get).toHaveBeenCalledWith(cssPath);
  });
});
