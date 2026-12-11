import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { KUJI_REVEAL_SOURCES } from '@/components/kuji/kuji-reveal-player';
import manifest from '../../worker-video-manifest.mjs';
import { kujiVideoPaths, serveKujiVideo } from '../../worker-video-range.mjs';

const origin = 'https://www.popboxstudio.com';
const videoUrl = `${origin}/kuji-reveal-desktop.mp4`;

function mockAsset() {
  return {
    fetch: vi.fn(async (request: Request) => new Response(
      request.method === 'HEAD' ? null : new ReadableStream({
        start(controller) {
          for (const chunk of ['0123', '456', '789']) {
            controller.enqueue(new TextEncoder().encode(chunk));
          }
          controller.close();
        },
      }),
      {
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': '10',
          ETag: '"video"',
        },
      },
    )),
  };
}

describe('Kuji video byte-range delivery', () => {
  it.each([
    ['bytes=2-6', 'bytes 2-6/10', '23456'],
    ['bytes=7-', 'bytes 7-9/10', '789'],
    ['bytes=-3', 'bytes 7-9/10', '789'],
    ['bytes=8-20', 'bytes 8-9/10', '89'],
  ])('streams only %s with byte range metadata', async (range, contentRange, body) => {
    const assets = mockAsset();
    const response = await serveKujiVideo(new Request(videoUrl, {
      headers: { Range: range, 'If-Range': '"video"' },
    }), assets);
    expect(response?.status).toBe(206);
    expect(response?.headers.get('Content-Range')).toBe(contentRange);
    expect(response?.headers.get('Content-Length')).toBe(String(body.length));
    expect(response?.headers.get('Accept-Ranges')).toBe('bytes');
    expect(response?.headers.get('Content-Type')).toBe('video/mp4');
    expect(response?.headers.get('ETag')).toBe('"video"');
    expect(await response?.text()).toBe(body);
    expect(assets.fetch.mock.calls[0][0].headers.has('Range')).toBe(false);
  });

  it.each(['bytes=10-', 'bytes=5-2', 'bytes=-0'])('returns 416 for %s', async (range) => {
    const response = await serveKujiVideo(new Request(videoUrl, { headers: { Range: range } }), mockAsset());
    expect(response?.status).toBe(416);
    expect(response?.headers.get('Content-Range')).toBe('bytes */10');
    expect(await response?.text()).toBe('');
  });

  it('serves both reveal films and nothing else', () => {
    expect(kujiVideoPaths).toEqual(['/kuji-reveal-desktop.mp4', '/kuji-reveal-mobile.mp4']);
    expect(serveKujiVideo(new Request(`${origin}/kuji-reveal.mp4`), mockAsset())).toBeUndefined();
    expect(serveKujiVideo(new Request(`${origin}/store-logo.png`), mockAsset())).toBeUndefined();
    expect(serveKujiVideo(new Request(videoUrl, { method: 'POST' }), mockAsset())).toBeUndefined();
  });

  it('routes every reveal film the player uses through the worker', () => {
    const wrangler = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '')) as {
      assets: { run_worker_first: string[] };
    };
    const previewPolicy = readFileSync('worker-preview-policy.mjs', 'utf8');
    const playerPaths = Object.values(KUJI_REVEAL_SOURCES).map((source) => source.src).sort();
    expect(playerPaths).toEqual([...kujiVideoPaths].sort());
    expect([...wrangler.assets.run_worker_first].sort()).toEqual([...kujiVideoPaths].sort());
    expect(Object.keys(manifest).sort()).toEqual([...kujiVideoPaths].sort());
    for (const source of Object.values(KUJI_REVEAL_SOURCES)) {
      expect(previewPolicy).toContain(`'${source.src}'`);
      expect(previewPolicy).toContain(`'${source.poster}'`);
    }
  });

  it('keeps the generated manifest in step with the shipped files', () => {
    for (const path of kujiVideoPaths) {
      const bytes = readFileSync(`public${path}`);
      expect(manifest[path as keyof typeof manifest].size).toBe(statSync(`public${path}`).size);
      expect(manifest[path as keyof typeof manifest].sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    }
  });

  it.each(['/kuji-reveal-desktop.mp4', '/kuji-reveal-mobile.mp4'])(
    'uses the manifest length for %s when the binding omits Content-Length',
    async (path) => {
      const size = statSync(`public${path}`).size;
      const url = `${origin}${path}`;
      const assets = { fetch: vi.fn(async () => new Response('0', { headers: { 'Content-Type': 'video/mp4' } })) };
      const response = await serveKujiVideo(new Request(url, { headers: { Range: 'bytes=0-0' } }), assets);
      expect(response?.status).toBe(206);
      expect(response?.headers.get('Content-Range')).toBe(`bytes 0-0/${size}`);
      expect(await response?.text()).toBe('0');
      const head = await serveKujiVideo(new Request(url, { method: 'HEAD' }), assets);
      expect(head?.headers.get('Content-Length')).toBe(String(size));
      expect(head?.headers.get('Accept-Ranges')).toBe('bytes');
      expect(await head?.text()).toBe('');
    },
  );

  it('keeps HEAD, full GET, and a stale If-Range on the full asset', async () => {
    const assets = mockAsset();
    const head = await serveKujiVideo(new Request(videoUrl, { method: 'HEAD' }), assets);
    expect(head?.status).toBe(200);
    expect(head?.headers.get('Content-Length')).toBe('10');
    expect(await head?.text()).toBe('');
    const full = await serveKujiVideo(new Request(videoUrl), assets);
    expect(full?.status).toBe(200);
    expect(await full?.text()).toBe('0123456789');
    const stale = await serveKujiVideo(new Request(videoUrl, {
      headers: { Range: 'bytes=1-3', 'If-Range': '"old"' },
    }), assets);
    expect(stale?.status).toBe(200);
    expect(await stale?.text()).toBe('0123456789');
  });
});
