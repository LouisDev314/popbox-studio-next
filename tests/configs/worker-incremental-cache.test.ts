import { describe, expect, it, vi } from 'vitest';
import { createRendererIncrementalCache } from '../../worker-incremental-cache.mjs';

const key = 'incremental-cache/build-a/page';
const seedValue = { value: 'built page', lastModified: 100 };
const liveValue = { value: 'regenerated page', lastModified: 200 };

function createFixture() {
  const entries = new Map<string, string | null>();
  const storage = { get: entries.get.bind(entries), put: entries.set.bind(entries) };
  const seed = { get: vi.fn(async () => seedValue), put: vi.fn(), delete: vi.fn() };
  return { cache: createRendererIncrementalCache(storage, seed), seed, entries };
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
