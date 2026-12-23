import { setTimeout as wait } from 'node:timers/promises';
import axios from 'axios';

const origin = 'https://www.popboxstudio.com';
const signInPath = '/account/sign-in';
const http = axios.create({
  baseURL: origin,
  maxContentLength: 5 * 1024 * 1024,
  maxRedirects: 0,
  responseType: 'text',
  timeout: 5_000,
  validateStatus: () => true,
});

export async function checkSignIn(client, { clientId, commit }) {
  const page = await client.get(signInPath);
  if (page.status !== 200 || !page.data.includes('Sign in to your account')
    || !page.headers['cache-control']?.includes('no-store')) {
    return 'Production sign-in did not return its private login page.';
  }

  if (commit && !page.data.includes(`data-popbox-build="${commit}"`)) {
    return 'Production sign-in did not serve the expected build commit.';
  }

  const paths = [...new Set(Array.from(
    page.data.matchAll(/\b(?:src|href)="(\/_next\/static\/[a-z\d._~/-]+\.(?:js|css))"/gi),
    ([, path]) => path,
  ))];
  if (!paths.some((path) => path.endsWith('.js')) || !paths.some((path) => path.endsWith('.css'))) {
    return 'Production sign-in did not reference both JavaScript and CSS assets.';
  }

  let googleConfigured = false;
  for (let index = 0; index < paths.length; index += 6) {
    const assets = await Promise.all(paths.slice(index, index + 6).map(async (path) => {
      const asset = await client.get(path);
      const isJavaScript = path.endsWith('.js');
      const contentType = asset.headers['content-type'] ?? '';
      const validContentType = isJavaScript ? /javascript|ecmascript/i.test(contentType) : /text\/css/i.test(contentType);
      return {
        available: asset.status === 200 && validContentType && asset.data.length > 0,
        googleConfigured: Boolean(isJavaScript && clientId && asset.data.includes(clientId)),
      };
    }));
    if (assets.some((asset) => !asset.available)) {
      return 'At least one JavaScript or CSS asset referenced by production sign-in was unavailable.';
    }
    googleConfigured ||= assets.some((asset) => asset.googleConfigured);
  }

  return !clientId || googleConfigured ? null : 'The production sign-in bundle lacked the configured Google client ID.';
}

async function checkBrowserHydration(commit) {
  const { chromium, expect } = await import('@playwright/test');
  const browser = await chromium.launch().catch(() => null);
  if (!browser) return 'Production browser smoke could not launch Chromium.';
  try {
    const page = await browser.newPage({ locale: 'en-CA', viewport: { width: 1440, height: 1000 } });
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error));
    const response = await page.goto(new URL(signInPath, origin).href, { waitUntil: 'commit', timeout: 20_000 });
    if (response?.status() !== 200) return 'Production browser smoke did not receive HTTP 200 for sign-in.';
    if (commit && await page.locator('html').getAttribute('data-popbox-build', { timeout: 8_000 }) !== commit) {
      return 'The browser did not receive the expected production build commit.';
    }

    try {
      const decline = page.getByRole('button', { name: 'Decline', exact: true });
      const showPassword = page.getByRole('button', { name: 'Show password', exact: true });
      const visiblePassword = page.locator('#sign-in-password[type="text"]');

      // SSR makes the control visible before React can respond to a click.
      // Retry until the password field changes to text.
      await expect(async () => {
        if (await visiblePassword.isVisible()) return;
        if (await decline.isVisible()) await decline.click({ timeout: 2_500 });
        await showPassword.click({ timeout: 2_500 });
        await visiblePassword.waitFor({ state: 'visible', timeout: 750 });
      }).toPass({ timeout: 10_000, intervals: [250, 500, 1_000] });

      if (pageErrors.length > 0) return 'Production sign-in raised a browser error during hydration.';
    } catch {
      return 'Production sign-in did not hydrate its password control cleanly.';
    }

    // GIS creates its iframe after React loads the actual Google script.
    try {
      const googleButton = page.frameLocator('iframe[src^="https://accounts.google.com/gsi/"]').first()
        .getByRole('button', { name: /Continue with Google/i });
      await googleButton.waitFor({ state: 'visible', timeout: 10_000 });
      if (!await googleButton.isEnabled({ timeout: 5_000 })) throw new Error('Google sign-in is disabled.');
    } catch {
      return 'Production sign-in hydrated, but Google Identity Services did not render its button. Check GIS reachability and client configuration.';
    }
    return null;
  } finally {
    await browser.close();
  }
}

if (import.meta.main) {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
  const commit = process.env.WORKERS_CI_COMMIT_SHA?.trim();
  const checkBrowser = process.argv.includes('--browser');
  const awaitDeployment = process.argv.includes('--wait-for-deploy');
  if ((!clientId && !checkBrowser) || (awaitDeployment && !commit)) {
    console.error('Set NEXT_PUBLIC_GOOGLE_CLIENT_ID for the HTTP smoke or use --browser. Waiting for deployment also requires WORKERS_CI_COMMIT_SHA.');
    process.exitCode = 1;
  } else {
    // GitHub starts independently of Workers Builds. The native post-upload
    // check only needs to allow time for the active version to reach the edge.
    const delays = awaitDeployment
      ? [0, 10_000, 20_000, ...Array(12).fill(30_000)]
      : [0, 3_000, 8_000, 15_000, 25_000];
    let failure;
    for (const delay of delays) {
      if (delay > 0) await wait(delay);
      failure = await checkSignIn(http, { clientId, commit })
        .catch(() => 'Production sign-in or its assets could not be reached.');
      if (!failure) break;
    }

    if (!failure && checkBrowser) {
      failure = await checkBrowserHydration(commit)
        .catch(() => 'Production browser smoke could not load the sign-in page.');
    }

    if (failure) {
      console.error(failure);
      process.exitCode = 1;
    } else {
      console.log('Production sign-in served JavaScript and CSS.');
      if (commit) console.log('The page matched the intended build commit.');
      if (clientId) console.log('The browser assets included the configured Google client ID.');
      if (checkBrowser) console.log('Browser hydration and Google button initialization passed.');
    }
  }
}
