import { generateKeyPairSync } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

const playwrightPort = process.env.PLAYWRIGHT_PORT ?? '3001';
const playwrightBaseUrl = `http://localhost:${playwrightPort}`;
const playwrightJwtKeyPair = generateKeyPairSync('rsa', { modulusLength: 2048 });

process.env.PLAYWRIGHT_JWT_PRIVATE_KEY ??= playwrightJwtKeyPair.privateKey.export({
  format: 'pem',
  type: 'pkcs8',
}).toString();
process.env.PLAYWRIGHT_JWT_PUBLIC_JWK ??= JSON.stringify(
  playwrightJwtKeyPair.publicKey.export({ format: 'jwk' }),
);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  // The first visit to each page compiles it, because the web server starts without a cache.
  timeout: 60_000,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: playwrightBaseUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    {
      name: 'mobile',
      use: {
        ...devices['Desktop Chrome'],
        hasTouch: true,
        isMobile: true,
        viewport: { width: 390, height: 844 },
      },
    },
    {
      name: 'webkit-compatibility',
      testMatch: 'compatibility.spec.ts',
      use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 1000 } },
    },
  ],
  webServer: {
    // Start clean: from a saved Turbopack cache, Next 16.4 can reload every page in a loop
    // ("HMR hash mismatch"), which fails tests at random.
    command: `rm -rf .next-playwright && pnpm exec next dev -p ${playwrightPort}`,
    // The fake API starts in test fixtures, after Playwright verifies readiness.
    // A static route avoids depending on a successful homepage origin request.
    url: `${playwrightBaseUrl}/robots.txt`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NEXT_DIST_DIR: '.next-playwright',
      NEXT_TYPESCRIPT_CONFIG: 'tsconfig.playwright.json',
      NEXT_PUBLIC_API_BASE_URL: 'http://127.0.0.1:4010',
      NEXT_PUBLIC_GOOGLE_CLIENT_ID: 'google-e2e-client-id.apps.googleusercontent.com',
      NEXT_PUBLIC_SITE_URL: playwrightBaseUrl,
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:4010',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e',
      NEXT_PUBLIC_IS_SITE_OPEN: 'true',
    },
  },
});
