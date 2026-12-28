import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRendererIncrementalCache } from '../../worker-incremental-cache.mjs';

type ListOptions = { prefix?: string; start?: string; end?: string; limit?: number };

const key = 'incremental-cache/build-a/page';
const seedValue = { value: 'built page', lastModified: 100 };
const liveValue = { value: 'regenerated page', lastModified: 200 };

function createFixture() {
  const entries = new Map<string, string | null>();
  const storage = {
    get: entries.get.bind(entries),
    put: vi.fn((name: string, value: string | null) => { entries.set(name, value); }),
    delete: vi.fn((name: string) => entries.delete(name)),
    // Durable Object storage lists keys in order: `start` is included and `end` is not.
    list: vi.fn(({ prefix = '', start = '', end, limit }: ListOptions) => [...entries]
      .filter(([name]) => name.startsWith(prefix) && name >= start && (end === undefined || name < end))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(0, limit)),
  };
  const seed = { get: vi.fn(async () => seedValue), put: vi.fn(), delete: vi.fn() };
  return { cache: createRendererIncrementalCache(storage, seed), seed, entries, storage };
}

describe('Worker incremental cache', () => {
  it('reads an untouched build seed without copying it into runtime storage', async () => {
    const { cache, entries, seed } = createFixture();

    expect(await cache.get(key, 'json')).toEqual(seedValue);
    expect(seed.get).toHaveBeenCalledExactlyOnceWith(key, 'json');
    expect(entries.size).toBe(0);
  });

  it('serves regenerated data with its timestamp and never writes to Workers KV', async () => {
    const { cache, seed } = createFixture();

    await cache.put(key, JSON.stringify(liveValue));

    expect(await cache.get(key, 'json')).toEqual(liveValue);
    expect(seed.get).not.toHaveBeenCalled();
    expect(seed.put).not.toHaveBeenCalled();
  });

  it('suppresses a deleted seed until regeneration and leaves other build keys intact', async () => {
    const { cache, seed } = createFixture();

    await cache.delete(key);
    expect(await cache.get(key, 'json')).toBeNull();
    expect(seed.get).not.toHaveBeenCalled();
    expect(seed.delete).not.toHaveBeenCalled();
    expect(await cache.get('incremental-cache/build-b/page', 'json')).toEqual(seedValue);

    await cache.put(key, JSON.stringify(liveValue));
    expect(await cache.get(key, 'json')).toEqual(liveValue);
  });

  it('does not resurrect a seed when invalidation overlaps a slow read', async () => {
    const { cache, seed } = createFixture();
    let finishSeedRead!: (value: typeof seedValue) => void;
    seed.get.mockReturnValueOnce(new Promise(resolve => { finishSeedRead = resolve; }));

    const pending = cache.get(key, 'json');
    await cache.delete(key);
    finishSeedRead(seedValue);

    expect(await pending).toBeNull();
  });
});

describe('Cleanup of earlier builds', () => {
  const builtAt = Date.UTC(2026, 11, 28);
  const hour = 60 * 60 * 1000;
  const page = (build: string, name = 'page') => `store/${build}/${name}.cache`;
  const images = [
    'product-image-original/v1/storage/v1/object/public/product-images/products/a/front.jpg',
    'product-image-resized/v1/storage/v1/object/public/product-images/products/a/front.jpg?w=640',
  ];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: builtAt + hour });
    vi.stubGlobal('__BUILD_TIMESTAMP_MS__', builtAt);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('removes earlier builds and keeps this build, product images and other keys', async () => {
    const { cache, entries } = createFixture();
    // Build IDs may contain "-" and "_", and may start with the whole of another ID.
    const oldBuilds = ['AAA', 'build', 'build-a-', 'build-a0', 'build-aa', 'build-a_', 'zzz'];
    oldBuilds.forEach((build) => entries.set(page(build), 'old'));
    entries.set(page('AAA', 'deleted'), null);
    const kept = [page('build-a', 'home'), page('build-a', 'deleted'), 'store-other/AAA/page.cache', ...images];
    kept.forEach((name) => entries.set(name, 'kept'));

    await cache.put(page('build-a'), 'new');

    expect([...entries.keys()].sort()).toEqual([...kept, page('build-a')].sort());
  });

  it('removes a few entries per saved page and stops looking when none are left', async () => {
    const { cache, entries, storage } = createFixture();
    for (let index = 0; index < 25; index += 1) {
      entries.set(page(index % 2 ? 'aaa' : 'zzz', String(index)), 'old');
    }

    const remaining = [];
    for (let index = 0; index < 4; index += 1) {
      await cache.put(page('build'), 'new');
      remaining.push(entries.size - 1);
    }

    expect(remaining).toEqual([15, 5, 0, 0]);
    expect(storage.delete).toHaveBeenCalledTimes(25);
    const lists = storage.list.mock.calls.length;
    await cache.put(page('build'), 'new');
    expect(storage.list).toHaveBeenCalledTimes(lists);
  });

  it('keeps earlier builds for an hour after a release', async () => {
    const { cache, entries } = createFixture();
    entries.set(page('old'), 'old');

    vi.setSystemTime(builtAt + hour - 1);
    await cache.put(page('build'), 'new');
    expect(entries.has(page('old'))).toBe(true);

    vi.setSystemTime(builtAt + hour);
    await cache.put(page('build'), 'new');
    expect(entries.has(page('old'))).toBe(false);
  });

  it('frees space before saving, so a full store recovers', async () => {
    const { cache, entries, storage } = createFixture();
    entries.set(page('old'), 'old');
    storage.put.mockImplementation((name, value) => {
      if (entries.has(page('old'))) {
        throw new Error('SQLITE_FULL');
      }
      entries.set(name, value);
    });

    await cache.put(page('build'), 'new');

    expect([...entries.keys()]).toEqual([page('build')]);
  });

  it('still saves the page when the cleanup fails, and tries again on the next one', async () => {
    const { cache, entries, storage } = createFixture();
    entries.set(page('old'), 'old');
    storage.delete.mockImplementationOnce(() => { throw new Error('Daily write limit reached'); });

    await cache.put(page('build'), 'new');
    expect([...entries.keys()].sort()).toEqual([page('build'), page('old')]);

    await cache.put(page('build'), 'newer');
    expect([...entries]).toEqual([[page('build'), 'newer']]);
  });
});
