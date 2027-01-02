import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { patchPendingPages } from '../../scripts/patch-worker-build.mjs';
import '../../worker-pending-pages.mjs';

type TBatcher = { batch: (key: string, load: () => Promise<string>) => Promise<string> };

const cloudflareContext = Symbol.for('__cloudflare-context__');
const batcherPath = createRequire(import.meta.url).resolve('next/dist/lib/batcher.js');

/** Next's own Batcher, patched like the Worker build. */
function createBatcher(): TBatcher {
  const { code, count } = patchPendingPages(readFileSync(batcherPath, 'utf8'));
  expect(count).toBe(1);
  const loaded = { exports: {} as { Batcher: { create: () => TBatcher } } };
  new Function('module', 'exports', 'require', code)(loaded, loaded.exports, createRequire(batcherPath));
  return loaded.exports.Batcher.create();
}

describe('pending pages in the Worker', () => {
  afterEach(() => vi.unstubAllGlobals());

  const useRenderer = (ctx: object) => vi.stubGlobal(cloudflareContext as unknown as string, { ctx });

  it('loads a page again when its renderer was replaced before the page was ready', async () => {
    const batcher = createBatcher();
    useRenderer({});
    void batcher.batch('/', () => new Promise(() => {}));
    await Promise.resolve();

    useRenderer({});
    await expect(batcher.batch('/', async () => 'homepage')).resolves.toBe('homepage');
  });

  it('still loads a page once for visitors who open it together', async () => {
    const batcher = createBatcher();
    const load = vi.fn(async () => 'homepage');
    useRenderer({});

    await expect(Promise.all([batcher.batch('/', load), batcher.batch('/', load)])).resolves.toEqual(['homepage', 'homepage']);
    expect(load).toHaveBeenCalledTimes(1);

    await batcher.batch('/', load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('stops the build when Next no longer has the code to patch', () => {
    expect(() => patchPendingPages('class Batcher {}')).toThrow('Update scripts/patch-worker-build.mjs');
  });
});
