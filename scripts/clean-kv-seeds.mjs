import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import axios from 'axios';

// Every release uploads its first pages (seeds) to Workers KV, which holds 1 GB on Workers Free.
// Removes those of old builds. `pnpm deploy:cloudflare` runs it before each upload.
// Without --delete it only lists what it would remove.
const KEPT_BUILDS = 5;
// Workers Free allows 1,000 deletes per UTC day and emails a warning at 90%. A larger backlog continues on a later day.
const DAILY_DELETES = 800;
const PARALLEL_READS = 8;
const REQUEST_TIMEOUT_MS = 60_000;
const RUN_TIMEOUT_MS = 5 * 60_000;

/** The build a Worker version serves, read from its code. */
export function readBuildId(version) {
  const ids = new Set((version.modules ?? []).flatMap(({ content_base64: content }) => (
    Array.from(
      Buffer.from(content ?? '', 'base64').toString('latin1').matchAll(/OPEN_NEXT_BUILD_ID\s*=\s*"([\w-]+)"/g),
      ([, id]) => id,
    )
  )));
  if (ids.size !== 1) {
    throw new Error(`Version ${version.id} does not name one build.`);
  }
  return [...ids][0];
}

/** Seed names by build. Names are `<prefix>/<buildId>/<hash>.<type>`. */
async function listSeeds(client, kvPath, prefix) {
  const builds = new Map();
  let cursor;
  do {
    const { data } = await client.get(`${kvPath}/keys`, { params: { prefix: `${prefix}/`, limit: 1000, cursor } });
    for (const { name } of data.result) {
      const buildId = name.split('/')[1];
      builds.set(buildId, [...(builds.get(buildId) ?? []), name]);
    }
    cursor = data.result_info?.cursor;
  } while (cursor);
  return builds;
}

async function getLiveVersions(client, workerName) {
  const { data } = await client.get(`/workers/scripts/${workerName}/deployments`);
  // The first deployment is the one serving traffic.
  const versionIds = data.result.deployments[0]?.versions.map((version) => version.version_id) ?? [];
  if (versionIds.length === 0) {
    throw new Error('Cloudflare did not report a live version.');
  }
  return versionIds;
}

/** The live builds and the newest few, read from Cloudflare's own versions. */
async function getKeptBuilds(client, workerName, liveVersions) {
  const { data } = await client.get(`/workers/scripts/${workerName}/versions`, { params: { per_page: 25 } });
  const versionIds = data.result.items.toSorted((a, b) => b.number - a.number).map(({ id }) => id);
  const buildIds = new Map();
  const readBuilds = (ids) => Promise.all(ids.map(async (versionId) => {
    if (!buildIds.has(versionId)) {
      const { data: version } = await client.get(`/workers/workers/${workerName}/versions/${versionId}`, {
        params: { include: 'modules' },
      });
      buildIds.set(versionId, readBuildId(version.result));
    }
    return buildIds.get(versionId);
  }));

  const live = new Set(await readBuilds(liveVersions));
  const newest = new Set();
  // A settings change adds a version of the same build, so count builds and not versions.
  while (newest.size < KEPT_BUILDS && versionIds.length > 0) {
    const next = await readBuilds(versionIds.splice(0, KEPT_BUILDS - newest.size));
    next.forEach((buildId) => newest.add(buildId));
  }
  return { live, kept: new Set([...live, ...newest]) };
}

async function measureSeeds(client, kvPath, names) {
  let bytes = 0;
  let commit;
  for (let index = 0; index < names.length; index += 100) {
    const { data } = await client.post(`${kvPath}/bulk/get`, { keys: names.slice(index, index + 100) });
    for (const [name, value] of Object.entries(data.result.values)) {
      bytes += Buffer.byteLength(name) + Buffer.byteLength(value ?? '');
      commit ??= value?.match(/data-popbox-build=\\?"([\da-f]{7})/)?.[1];
    }
  }
  return { bytes, commit };
}

const toMb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

/**
 * @param {Pick<import('axios').AxiosInstance, 'get' | 'post' | 'put'>} client
 * @param {{ workerName: string, namespaceId: string, prefix: string, localBuildId?: string, shouldDelete: boolean, now?: Date }} options
 */
export async function cleanSeeds(client, { workerName, namespaceId, prefix, localBuildId, shouldDelete, now = new Date() }) {
  const kvPath = `/storage/kv/namespaces/${namespaceId}`;
  const liveVersions = await getLiveVersions(client, workerName);
  const { live, kept } = await getKeptBuilds(client, workerName, liveVersions);
  const seeds = await listSeeds(client, kvPath, prefix);

  for (const buildId of live) {
    if (!seeds.has(buildId)) {
      throw new Error(`The live build ${buildId} has no seeds, so the list can't be trusted.`);
    }
  }
  if (localBuildId) {
    // A repeated deploy may have uploaded these already.
    kept.add(localBuildId);
  }

  const oldBuilds = [...seeds].filter(([buildId]) => !kept.has(buildId));
  const oldNames = oldBuilds.flatMap(([, names]) => names);
  console.log(`Live build: ${[...live].join(', ')}`);
  console.log(`Kept builds: ${[...kept].join(', ')}`);

  if (!shouldDelete) {
    let total = 0;
    for (let index = 0; index < oldBuilds.length; index += PARALLEL_READS) {
      await Promise.all(oldBuilds.slice(index, index + PARALLEL_READS).map(async ([buildId, names]) => {
        const { bytes, commit } = await measureSeeds(client, kvPath, names);
        total += bytes;
        console.log(`${buildId}  commit ${commit ?? 'unknown'}  ${names.length} seeds  ${toMb(bytes)}`);
      }));
    }
    console.log(`Would remove ${oldBuilds.length} of ${seeds.size} builds: ${oldNames.length} seeds, ${toMb(total)}, at most ${DAILY_DELETES} seeds a day.`);
    return;
  }

  // Several releases can share a day, so the day's count is kept in KV. It expires by itself.
  const countPath = `${kvPath}/values/${encodeURIComponent(`seed-cleanup/${now.toISOString().slice(0, 10)}`)}`;
  const { data: count, status } = await client.get(countPath, {
    validateStatus: (code) => code === 200 || code === 404,
  });
  const deletedToday = status === 404 ? 0 : Number(count);
  if (!Number.isInteger(deletedToday)) {
    throw new Error('The delete count of today is unreadable.');
  }

  const names = oldNames.slice(0, Math.max(0, DAILY_DELETES - deletedToday));
  if (names.length === 0) {
    console.log(`Nothing removed. ${oldNames.length} old seeds are left, and ${deletedToday} were removed today.`);
    return;
  }

  // A rollback during this run can bring back a build that is about to go.
  if (String(await getLiveVersions(client, workerName)) !== String(liveVersions)) {
    throw new Error('The live version changed during the clean-up.');
  }

  const { data } = await client.post(`${kvPath}/bulk/delete`, names);
  const failed = data.result?.unsuccessful_keys?.length ?? 0;
  console.log(`Removed ${names.length - failed} old seeds. ${oldNames.length - names.length + failed} are left for a later run.`);
  // Saved last, because a full KV refuses writes until something is removed.
  await client.put(countPath, String(deletedToday + names.length), {
    params: { expiration_ttl: 2 * 24 * 60 * 60 },
    headers: { 'Content-Type': 'text/plain' },
  });
}

function readLocalBuildId() {
  try {
    return readFileSync(new URL('../.open-next/assets/BUILD_ID', import.meta.url), 'utf8').trim();
  } catch {
    return undefined;
  }
}

async function run() {
  const { unstable_readConfig: readConfig } = await import('wrangler');
  const config = readConfig({ config: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)) });

  // Wrangler finds the build token on Cloudflare and the signed-in user on a computer.
  const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
  const { token } = JSON.parse(execFileSync(process.execPath, [wrangler, 'auth', 'token', '--json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: REQUEST_TIMEOUT_MS,
  }));
  const client = axios.create({
    baseURL: 'https://api.cloudflare.com/client/v4',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(RUN_TIMEOUT_MS),
    timeout: REQUEST_TIMEOUT_MS,
  });

  let accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!accountId) {
    const { data } = await client.get('/accounts');
    if (data.result.length !== 1) {
      throw new Error('Set CLOUDFLARE_ACCOUNT_ID, because the sign-in has several accounts.');
    }
    accountId = data.result[0].id;
  }
  client.defaults.baseURL += `/accounts/${accountId}`;

  await cleanSeeds(client, {
    workerName: config.name,
    namespaceId: config.kv_namespaces.find(({ binding }) => binding === 'NEXT_INC_CACHE_KV').id,
    prefix: config.vars.NEXT_INC_CACHE_KV_PREFIX,
    localBuildId: readLocalBuildId(),
    shouldDelete: process.argv.includes('--delete'),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await run();
  } catch (error) {
    // The deploy command goes on after a failure. The next release tries again.
    console.error(`Old build seeds were not cleaned up: ${error.message}`);
    process.exitCode = 1;
  }
}
