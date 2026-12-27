import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import nextConfig from '@/next.config';

describe('Cloudflare production build configuration', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('WORKERS_CI', '1');
    vi.stubEnv('WORKERS_CI_BRANCH', 'main');
    vi.stubEnv('WORKERS_CI_COMMIT_SHA', 'a'.repeat(40));
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'https://backend.example.com');
    vi.stubEnv('POPBOX_PREVIEW_READ_ONLY', undefined);
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', 'test-only.apps.googleusercontent.com');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://www.popboxstudio.com');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://fixture.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_fixture');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    { state: 'missing', clientId: undefined },
    { state: 'empty', clientId: '' },
    { state: 'whitespace-only', clientId: '   ' },
    { state: 'malformed', clientId: 'example.invalid' },
  ])('rejects a $state Google client ID on the native production branch', async ({ clientId }) => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', clientId);

    await expect(import('@/next.config')).rejects.toThrow(
      new Error('Cloudflare production builds require a valid NEXT_PUBLIC_GOOGLE_CLIENT_ID in Workers Builds variables.'),
    );
  });

  it('requires an explicit production site URL', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', ' ');

    await expect(import('@/next.config')).rejects.toThrow(
      'Cloudflare production builds require NEXT_PUBLIC_SITE_URL in Workers Builds variables.',
    );
  });

  it.each([
    {
      variable: 'NEXT_PUBLIC_SUPABASE_URL',
      value: undefined,
      message: 'NEXT_PUBLIC_SUPABASE_URL is required for authentication.',
    },
    {
      variable: 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
      value: ' ',
      message: 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is required for authentication.',
    },
    {
      variable: 'NEXT_PUBLIC_SUPABASE_URL',
      value: 'malformed-supabase-url',
      message: 'NEXT_PUBLIC_SUPABASE_URL must be a valid absolute URL.',
    },
  ])('rejects an invalid $variable on the native production branch', async ({ variable, value, message }) => {
    vi.stubEnv(variable, value);

    await expect(import('@/next.config')).rejects.toThrow(new Error(message));
  });

  it.each(['https://preview.example.com', 'https://www.popboxstudio.com/staging', 'http://www.popboxstudio.com'])(
    'rejects an incorrect deployment canonical URL (%s)',
    async (siteUrl) => {
      vi.stubEnv('NEXT_PUBLIC_SITE_URL', siteUrl);

      await expect(import('@/next.config')).rejects.toThrow(
        'Cloudflare production builds require NEXT_PUBLIC_SITE_URL to be https://www.popboxstudio.com.',
      );
    },
  );

  it.each(['http://localhost:3000', 'https://backend.example.com/api', 'https://www.popboxstudio.com'])(
    'rejects an unsuitable production API origin (%s)',
    async (apiUrl) => {
      vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', apiUrl);

      await expect(import('@/next.config')).rejects.toThrow('NEXT_PUBLIC_API_BASE_URL');
    },
  );

  it('rejects an insecure production Supabase origin', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://fixture.supabase.co');

    await expect(import('@/next.config')).rejects.toThrow('NEXT_PUBLIC_SUPABASE_URL must be an HTTPS origin');
  });

  it('rejects a server-only key in the browser auth setting', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_secret_fixture');

    await expect(import('@/next.config')).rejects.toThrow(
      'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key.',
    );
  });

  it('rejects a populated but malformed optional analytics configuration', async () => {
    vi.stubEnv('NEXT_PUBLIC_GA_MEASUREMENT_ID', 'UA-12345');

    await expect(import('@/next.config')).rejects.toThrow('NEXT_PUBLIC_GA_MEASUREMENT_ID');
  });

  it('requires the native release commit for the deployment smoke check', async () => {
    vi.stubEnv('WORKERS_CI_COMMIT_SHA', '');

    await expect(import('@/next.config')).rejects.toThrow('WORKERS_CI_COMMIT_SHA');
  });

  it('exposes the non-secret native commit in the production build', async () => {
    const { default: config } = await import('@/next.config');
    expect(config.env).toHaveProperty('POPBOX_BUILD_COMMIT', 'a'.repeat(40));
  });

  it('accepts the required production configuration with optional public integrations unset', async () => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_MAPS_API_KEY', undefined);
    vi.stubEnv('NEXT_PUBLIC_GA_MEASUREMENT_ID', undefined);
    vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', undefined);

    await expect(import('@/next.config')).resolves.toHaveProperty('default');
  });

  it('rejects a read-only preview flag on the native production branch', async () => {
    vi.stubEnv('POPBOX_PREVIEW_READ_ONLY', 'true');

    await expect(import('@/next.config')).rejects.toThrow(
      'Cloudflare production builds must leave POPBOX_PREVIEW_READ_ONLY disabled.',
    );
  });

  it.each([
    { build: 'native preview', workersCi: '1', branch: 'preview', ci: 'true', preview: 'true' },
    { build: 'local', workersCi: undefined, branch: undefined, ci: undefined, preview: undefined },
    { build: 'GitHub CI', workersCi: undefined, branch: undefined, ci: 'true', preview: undefined },
  ])('allows a $build build without production auth and site variables', async ({
    workersCi, branch, ci, preview,
  }) => {
    vi.stubEnv('WORKERS_CI', workersCi);
    vi.stubEnv('WORKERS_CI_BRANCH', branch);
    vi.stubEnv('CI', ci);
    vi.stubEnv('POPBOX_PREVIEW_READ_ONLY', preview);
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', undefined);
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', undefined);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', undefined);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', undefined);

    await expect(import('@/next.config')).resolves.toHaveProperty('default');
  });
});

describe('local development guard', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('ALLOW_REMOTE_SERVICES', undefined);
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'http://localhost:3000');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_local');
    vi.stubEnv('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'pk_test_local');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('runs next dev against the local stack and allows its local image host', async () => {
    const { default: config } = await import('@/next.config');

    expect(config.images?.remotePatterns).toContainEqual({
      protocol: 'http',
      hostname: '127.0.0.1',
      port: '54321',
      pathname: '/storage/v1/object/public/product-images/products/**',
    });
    expect(config.images?.dangerouslyAllowLocalIP).toBe(true);
  });

  it.each([
    { variable: 'NEXT_PUBLIC_API_BASE_URL', value: 'https://backend.example.com' },
    { variable: 'NEXT_PUBLIC_SUPABASE_URL', value: 'https://fixture.supabase.co' },
    { variable: 'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', value: 'pk_live_fixture' },
  ])('refuses a remote or live $variable in next dev', async ({ variable, value }) => {
    vi.stubEnv(variable, value);

    await expect(import('@/next.config')).rejects.toThrow(`next dev must use local services, but ${variable}`);
  });

  it('allows remote services in next dev only when ALLOW_REMOTE_SERVICES=1', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'https://backend.example.com');
    vi.stubEnv('ALLOW_REMOTE_SERVICES', '1');

    await expect(import('@/next.config')).resolves.toHaveProperty('default');
  });

  it('keeps local IP images disabled for a hosted Supabase project', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://fixture.supabase.co');

    const { default: config } = await import('@/next.config');

    expect(config.images?.dangerouslyAllowLocalIP).toBeUndefined();
  });
});

describe('Next.js redirects', () => {
  it('permanently redirects the legacy home route before rendering', async () => {
    const redirects = await nextConfig.redirects?.();

    expect(redirects).toContainEqual({
      source: '/home',
      destination: '/',
      permanent: true,
    });
  });

  it.each([
    ['/collections/blind-box', '/collections/blind-boxes'],
    [
      '/products/ichiban-kuji-crayon-shin-chan-my-memory-collection',
      '/products/ichiban-kuji-crayon-shin-chan-my-memories-collection',
    ],
    ['/products/chiikawa-keychain-blindbox', '/collections/chiikawa'],
    [
      '/products/sanrio-sugarbunnies-glitter-jewel-seals-sticker-sheet',
      '/products/sanrio-sugarbunnies-glitter-jewel-sticker-sheet',
    ],
    [
      '/products/sanrio-my-melody-pacifier-baby-series-plush-pendant',
      '/products/sanrio-baby-plush-mascot-keychain',
    ],
  ])('permanently forwards the old address %s to %s', async (source, destination) => {
    const redirects = await nextConfig.redirects?.();

    expect(redirects).toContainEqual({ source, destination, permanent: true });
  });
});

describe('Next.js security headers', () => {
  it('stops other sites from framing any page', async () => {
    const [rule] = await nextConfig.headers?.() ?? [];

    expect(rule?.source).toBe('/((?!api/).*)');
    expect(rule?.headers).toEqual(expect.arrayContaining([
      { key: 'Content-Security-Policy', value: 'frame-ancestors \'none\'' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    ]));
  });
});

describe('Next.js image optimization', () => {
  it('uses the restrained variants needed by storefront and fixed thumbnails', () => {
    expect(nextConfig.images?.deviceSizes).toEqual([414, 640, 828, 1024, 1280, 1920]);
    expect(nextConfig.images?.imageSizes).toEqual([32, 64, 128, 256]);
    expect(nextConfig.images?.formats).toEqual(['image/webp']);
    expect(nextConfig.images?.qualities).toEqual([75]);
    expect(nextConfig.images?.minimumCacheTTL).toBe(2678400);
  });

  it('only allows product images from the configured Supabase public bucket', () => {
    const remotePatterns = nextConfig.images?.remotePatterns ?? [];

    expect(remotePatterns).toContainEqual({
      protocol: 'https',
      hostname: 'bpclnekuanwtojarniyc.supabase.co',
      pathname: '/storage/v1/object/public/product-images/products/**',
    });
    expect(remotePatterns.length).toBeGreaterThan(0);
    expect(remotePatterns.every((pattern) => (
      pattern.protocol === 'https'
      && pattern.pathname === '/storage/v1/object/public/product-images/products/**'
    ))).toBe(true);

    const productImageUrl = new URL(
      'https://bpclnekuanwtojarniyc.supabase.co/storage/v1/object/public/product-images/products/product-id/prize.webp',
    );
    const unrelatedBucketUrl = new URL(
      'https://bpclnekuanwtojarniyc.supabase.co/storage/v1/object/public/avatars/products/product-id/prize.webp',
    );
    const unrelatedPathUrl = new URL(
      'https://bpclnekuanwtojarniyc.supabase.co/storage/v1/object/public/product-images/admin/previews/prize.webp',
    );
    const allowedPrefix = '/storage/v1/object/public/product-images/products/';

    expect(productImageUrl.pathname.startsWith(allowedPrefix)).toBe(true);
    expect(unrelatedBucketUrl.pathname.startsWith(allowedPrefix)).toBe(false);
    expect(unrelatedPathUrl.pathname.startsWith(allowedPrefix)).toBe(false);
  });
});
