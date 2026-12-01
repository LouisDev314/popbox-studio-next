import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import nextConfig from '@/next.config';

describe('Cloudflare production Google sign-in configuration', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('WORKERS_CI', '1');
    vi.stubEnv('WORKERS_CI_BRANCH', 'main');
    vi.stubEnv('POPBOX_PREVIEW_READ_ONLY', undefined);
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', undefined);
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

  it('accepts a configured production Google client ID', async () => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', 'test-only.apps.googleusercontent.com');

    await expect(import('@/next.config')).resolves.toHaveProperty('default');
  });

  it('rejects a read-only preview flag on the native production branch', async () => {
    vi.stubEnv('POPBOX_PREVIEW_READ_ONLY', 'true');
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', 'test-only.apps.googleusercontent.com');

    await expect(import('@/next.config')).rejects.toThrow(
      'Cloudflare production builds must leave POPBOX_PREVIEW_READ_ONLY disabled.',
    );
  });

  it('allows a native preview branch without a Google client ID', async () => {
    vi.stubEnv('WORKERS_CI_BRANCH', 'preview');
    vi.stubEnv('POPBOX_PREVIEW_READ_ONLY', 'true');

    await expect(import('@/next.config')).resolves.toHaveProperty('default');
  });

  it.each([
    { build: 'local', ci: undefined },
    { build: 'GitHub CI', ci: 'true' },
  ])('allows a $build build without a Google client ID', async ({ ci }) => {
    vi.stubEnv('WORKERS_CI', undefined);
    vi.stubEnv('WORKERS_CI_BRANCH', undefined);
    vi.stubEnv('CI', ci);

    await expect(import('@/next.config')).resolves.toHaveProperty('default');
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
});

describe('Next.js image optimization', () => {
  it('uses the restrained variants needed by storefront and fixed thumbnails', () => {
    expect(nextConfig.images?.deviceSizes).toEqual([414, 640, 768, 828, 1024, 1280, 1536, 1920]);
    expect(nextConfig.images?.imageSizes).toEqual([32, 48, 64, 96, 128, 256]);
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
