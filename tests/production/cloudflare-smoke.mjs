import { setTimeout as wait } from 'node:timers/promises';
import axios from 'axios';

const origin = 'https://www.popboxstudio.com';
const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
const http = axios.create({
  baseURL: origin,
  maxContentLength: 5 * 1024 * 1024,
  maxRedirects: 0,
  responseType: 'text',
  timeout: 5_000,
  validateStatus: () => true,
});

async function checkSignIn() {
  const page = await http.get('/account/sign-in');
  if (page.status !== 200 || !page.data.includes('Login to your account')
    || !page.headers['cache-control']?.includes('no-store')) {
    return 'Production sign-in did not return its private login page.';
  }

  const chunks = [...new Set(page.data.match(/\/_next\/static\/chunks\/[a-z\d._~-]+\.js\b/gi))];
  if (chunks.length === 0) return 'Production sign-in did not reference any JavaScript chunks.';

  let googleConfigured = false;
  for (let index = 0; index < chunks.length; index += 6) {
    const assets = await Promise.all(chunks.slice(index, index + 6).map((path) => http.get(path)));
    if (assets.some((asset) => asset.status !== 200
      || !/javascript|ecmascript/i.test(asset.headers['content-type'] ?? ''))) {
      return 'At least one JavaScript chunk referenced by production sign-in was unavailable.';
    }
    googleConfigured ||= assets.some((asset) => asset.data.includes(clientId));
  }

  return googleConfigured ? null : 'The production sign-in bundle lacked the configured Google client ID.';
}

if (!clientId) {
  console.error('Set NEXT_PUBLIC_GOOGLE_CLIENT_ID before running the Cloudflare production smoke check.');
  process.exitCode = 1;
} else {
  // The upload can finish before the new Worker and its asset manifest reach this edge.
  let failure;
  for (const delay of [0, 3_000, 8_000, 15_000, 25_000]) {
    if (delay > 0) await wait(delay);
    failure = await checkSignIn().catch(() => 'Production sign-in or its assets could not be reached.');
    if (!failure) break;
  }

  if (failure) {
    console.error(failure);
    process.exitCode = 1;
  } else {
    console.log('Production sign-in served its JavaScript and the configured Google client ID.');
  }
}
