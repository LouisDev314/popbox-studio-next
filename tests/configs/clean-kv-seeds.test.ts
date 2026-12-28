import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import packageJson from '../../package.json';
import { cleanSeeds, readBuildId } from '../../scripts/clean-kv-seeds.mjs';

const kvPath = '/storage/kv/namespaces/kv-id';
const countPath = `${kvPath}/values/seed-cleanup%2F2026-12-28`;
const now = new Date('2026-12-28T20:00:00Z');

function toVersion(id: string, code: string) {
  return { id, modules: [{ content_base64: Buffer.from(code).toString('base64') }] };
}

/** Cloudflare with one version for each build, oldest first, and `seedsPerBuild` seeds each. */
function createCloudflare({
  builds = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7'],
  live = ['v7'],
  seedsPerBuild = 2,
  keysPerPage = 2,
  deletedToday = undefined as string | undefined,
} = {}) {
  const versions = builds.map((build, index) => ({ id: `v${index + 1}`, number: index + 1, build }));
  const stored = new Map([...new Set(builds)].flatMap((build) => (
    Array.from({ length: seedsPerBuild }, (_, index): [string, string] => [
      `production/${build}/${index}.cache`,
      `<html data-popbox-build=\\"abcdef1234\\">${build}`,
    ])
  )));
  stored.set('renderer-preview/b1/0.cache', 'preview');

  const state = { live, count: deletedToday };
  const get = vi.fn(async (path: string, options?: { params?: Record<string, unknown> }): Promise<unknown> => {
    if (path === '/workers/scripts/store/deployments') {
      return { data: { result: { deployments: [
        { versions: state.live.map((id) => ({ version_id: id })) },
        { versions: [{ version_id: 'v1' }] },
      ] } } };
    }
    if (path === '/workers/scripts/store/versions') {
      return { data: { result: { items: versions.map(({ id, number }) => ({ id, number })) } } };
    }
    if (path.startsWith('/workers/workers/store/versions/')) {
      const version = versions.find(({ id }) => path.endsWith(`/${id}`));
      return { data: { result: toVersion(version!.id, `a.OPEN_NEXT_BUILD_ID="${version!.build}";`) } };
    }
    if (path === `${kvPath}/keys`) {
      const names = [...stored.keys()].filter((name) => name.startsWith(String(options?.params?.prefix)));
      const start = Number(options?.params?.cursor ?? 0);
      const cursor = start + keysPerPage < names.length ? String(start + keysPerPage) : '';
      return { data: { result: names.slice(start, start + keysPerPage).map((name) => ({ name })), result_info: { cursor } } };
    }
    if (path === countPath) {
      return state.count === undefined ? { status: 404, data: {} } : { status: 200, data: state.count };
    }
    throw new Error(`Unexpected GET ${path}`);
  });
  const put = vi.fn(async (_path: string, value: string, _options?: unknown) => {
    state.count = value;
  });
  const post = vi.fn(async (path: string, body: unknown): Promise<unknown> => {
    if (path === `${kvPath}/bulk/get`) {
      const { keys } = body as { keys: string[] };
      return { data: { result: { values: Object.fromEntries(keys.map((key) => [key, stored.get(key)])) } } };
    }
    if (path === `${kvPath}/bulk/delete`) {
      (body as string[]).forEach((name) => stored.delete(name));
      return { data: { result: { unsuccessful_keys: [] } } };
    }
    throw new Error(`Unexpected POST ${path}`);
  });

  return {
    state,
    get,
    put,
    post,
    seedsLeft: () => [...new Set([...stored.keys()].map((name) => name.split('/').slice(0, 2).join('/')))],
    clean: (options = {}) => cleanSeeds({ get, put, post } as unknown as Parameters<typeof cleanSeeds>[0], {
      workerName: 'store',
      namespaceId: 'kv-id',
      prefix: 'production',
      shouldDelete: true,
      now,
      ...options,
    }),
  };
}

let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

it('keeps the newest five builds and removes older ones, leaving other prefixes alone', async () => {
  const cloudflare = createCloudflare();

  await cloudflare.clean();

  expect(cloudflare.seedsLeft()).toEqual([
    'production/b3', 'production/b4', 'production/b5', 'production/b6', 'production/b7', 'renderer-preview/b1',
  ]);
});

it('keeps an old build that a rollback made live', async () => {
  const cloudflare = createCloudflare({ live: ['v1'] });

  await cloudflare.clean();

  expect(cloudflare.seedsLeft()).toContain('production/b1');
  expect(cloudflare.seedsLeft()).not.toContain('production/b2');
});

it('keeps every live build while traffic is split', async () => {
  const cloudflare = createCloudflare({ live: ['v7', 'v2'] });

  await cloudflare.clean();

  expect(cloudflare.seedsLeft()).toContain('production/b2');
  expect(cloudflare.seedsLeft()).not.toContain('production/b1');
});

it('counts builds, because a settings change adds a version of the same build', async () => {
  const cloudflare = createCloudflare({ builds: ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b6'] });

  await cloudflare.clean();

  expect(cloudflare.seedsLeft()).toContain('production/b2');
  expect(cloudflare.seedsLeft()).not.toContain('production/b1');
});

it('keeps the build that is being deployed', async () => {
  const cloudflare = createCloudflare();

  await cloudflare.clean({ localBuildId: 'b1' });

  expect(cloudflare.seedsLeft()).toContain('production/b1');
  expect(cloudflare.seedsLeft()).not.toContain('production/b2');
});

it('only lists builds and sizes in a dry run', async () => {
  const cloudflare = createCloudflare();

  await cloudflare.clean({ shouldDelete: false });

  expect(cloudflare.put).not.toHaveBeenCalled();
  expect(cloudflare.post.mock.calls.map(([path]) => path)).not.toContain(`${kvPath}/bulk/delete`);
  const output = log.mock.calls.flat().join('\n');
  expect(output).toContain('Live build: b7');
  expect(output).toContain('b1  commit abcdef1  2 seeds  0.0 MB');
  expect(output).toContain('Would remove 2 of 7 builds: 4 seeds');
});

it('stays within the daily delete limit across runs', async () => {
  const cloudflare = createCloudflare({ seedsPerBuild: 600, keysPerPage: 1000 });
  const countDeletes = () => cloudflare.post.mock.calls
    .filter(([path]) => path === `${kvPath}/bulk/delete`)
    .reduce((total, [, names]) => total + (names as string[]).length, 0);

  await cloudflare.clean();
  expect(countDeletes()).toBe(900);
  await cloudflare.clean();
  expect(countDeletes()).toBe(900);

  expect(cloudflare.put).toHaveBeenCalledExactlyOnceWith(countPath, '900', expect.anything());
});

it('counts deletes of earlier runs that day', async () => {
  const cloudflare = createCloudflare({ deletedToday: '897' });

  await cloudflare.clean();

  expect(cloudflare.post).toHaveBeenCalledExactlyOnceWith(`${kvPath}/bulk/delete`, expect.objectContaining({ length: 3 }));
  expect(cloudflare.state.count).toBe('900');
});

it('makes room even when a full KV refuses to save the count', async () => {
  const cloudflare = createCloudflare();
  cloudflare.put.mockRejectedValue(new Error('storage limit'));

  await expect(cloudflare.clean()).rejects.toThrow('storage limit');
  expect(cloudflare.seedsLeft()).not.toContain('production/b1');
});

it.each([
  ['Cloudflare names no live version', { live: [] }],
  ['the count of the day is unreadable', { deletedToday: 'oops' }],
])('removes nothing when %s', async (_reason, options) => {
  const cloudflare = createCloudflare(options);

  await expect(cloudflare.clean()).rejects.toThrow();
  expect(cloudflare.post).not.toHaveBeenCalled();
});

it('removes nothing when the live build has no seeds in the list', async () => {
  const cloudflare = createCloudflare();

  await expect(cloudflare.clean({ prefix: 'renderer-preview' })).rejects.toThrow('has no seeds');
  expect(cloudflare.post).not.toHaveBeenCalled();
});

it('removes nothing when the live version changes during the run', async () => {
  const cloudflare = createCloudflare();
  const { get } = cloudflare;
  const answer = get.getMockImplementation()!;
  get.mockImplementation(async (path, options) => {
    const response = await answer(path, options);
    if (path === `${kvPath}/keys`) {
      cloudflare.state.live = ['v1'];
    }
    return response;
  });

  await expect(cloudflare.clean()).rejects.toThrow('changed during the clean-up');
  expect(cloudflare.post).not.toHaveBeenCalled();
});

it('rejects a version whose code does not name exactly one build', () => {
  expect(readBuildId(toVersion('v1', 'x.OPEN_NEXT_BUILD_ID = "a_-1";y.OPEN_NEXT_BUILD_ID="a_-1"'))).toBe('a_-1');
  expect(() => readBuildId(toVersion('v1', 'no id'))).toThrow('v1');
  expect(() => readBuildId(toVersion('v1', 'OPEN_NEXT_BUILD_ID="a";OPEN_NEXT_BUILD_ID="b"'))).toThrow('v1');
});

it('deploys whether or not the clean-up succeeds', () => {
  expect(packageJson.scripts['deploy:cloudflare']).toBe(
    'node scripts/clean-kv-seeds.mjs --delete; opennextjs-cloudflare deploy',
  );
});
