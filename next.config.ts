import { withSentryConfig } from '@sentry/nextjs';
import type { NextConfig } from 'next';
import { nextImageVariants } from './configs/next-image-variants.mjs';
import getPublicEnvConfig, {
  resolveApiBaseUrl,
  resolveGaMeasurementId,
  resolveSiteUrl,
  resolveSupabasePublicConfig,
} from '@/configs/public-env';

const isCiBuild = process.env.CI === 'true' || process.env.CI === '1';
const isCloudflareProductionBuild = process.env.WORKERS_CI === '1' && process.env.WORKERS_CI_BRANCH === 'main';
const productionOrigin = 'https://www.popboxstudio.com';
const workersCommit = process.env.WORKERS_CI_COMMIT_SHA?.trim();
const sentryBuildExplicitlyEnabled = process.env.SENTRY_ENABLE_BUILD === 'true';
const sentryBuildExplicitlyDisabled = process.env.SENTRY_ENABLE_BUILD === 'false';
const shouldEnableSentryBuild = !sentryBuildExplicitlyDisabled
  && (isCiBuild || sentryBuildExplicitlyEnabled);

const sentryOrg = process.env.SENTRY_ORG?.trim();
const sentryProject = process.env.SENTRY_PROJECT?.trim();
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN?.trim();
const sentryRelease = workersCommit || process.env.SENTRY_RELEASE?.trim();
const hasRequiredSentryBuildEnv = Boolean(sentryOrg && sentryProject && sentryAuthToken);
const shouldApplySentryConfig = shouldEnableSentryBuild && hasRequiredSentryBuildEnv;

function requireHttpsOrigin(value: string, variableName: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || value !== url.origin) {
    throw new Error(`${variableName} must be an HTTPS origin without a path or credentials in Workers Builds.`);
  }
}

const localHostnames = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLocalUrl(value: string | undefined) {
  if (!value?.trim()) {
    return true;
  }
  try {
    return localHostnames.has(new URL(value).hostname);
  } catch {
    // Invalid URLs are reported by their own validation.
    return true;
  }
}

// `next dev` must run against the local stack so development never touches production data, auth or
// live payments. ALLOW_REMOTE_SERVICES=1 is the deliberate escape hatch.
if (process.env.NODE_ENV === 'development' && process.env.ALLOW_REMOTE_SERVICES?.trim() !== '1') {
  const remoteSettings = [
    ['NEXT_PUBLIC_API_BASE_URL', resolveApiBaseUrl()],
    ['NEXT_PUBLIC_SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL],
  ].filter(([, value]) => !isLocalUrl(value)).map(([name]) => name);

  if (process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim().startsWith('pk_live_')) {
    remoteSettings.push('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (live key)');
  }

  if (remoteSettings.length) {
    throw new Error(
      `next dev must use local services, but ${remoteSettings.join(', ')} `
      + `${remoteSettings.length > 1 ? 'point' : 'points'} elsewhere. `
      + 'Start the local stack (pnpm --dir ../popbox-studio-node db:start) and use the values in .env.example, '
      + 'or set ALLOW_REMOTE_SERVICES=1 on purpose.',
    );
  }
}

if (isCloudflareProductionBuild) {
  if (process.env.POPBOX_PREVIEW_READ_ONLY === 'true') {
    throw new Error('Cloudflare production builds must leave POPBOX_PREVIEW_READ_ONLY disabled.');
  }

  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? '';
  if (!/^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(googleClientId)) {
    throw new Error('Cloudflare production builds require a valid NEXT_PUBLIC_GOOGLE_CLIENT_ID in Workers Builds variables.');
  }

  if (!process.env.NEXT_PUBLIC_SITE_URL?.trim()) {
    throw new Error('Cloudflare production builds require NEXT_PUBLIC_SITE_URL in Workers Builds variables.');
  }

  if (resolveSiteUrl() !== productionOrigin) {
    throw new Error(`Cloudflare production builds require NEXT_PUBLIC_SITE_URL to be ${productionOrigin}.`);
  }

  if (!process.env.NEXT_PUBLIC_API_BASE_URL?.trim()) {
    throw new Error('Cloudflare production builds require NEXT_PUBLIC_API_BASE_URL in Workers Builds variables.');
  }
  const apiUrl = resolveApiBaseUrl();
  requireHttpsOrigin(apiUrl, 'NEXT_PUBLIC_API_BASE_URL');
  if ([productionOrigin, 'https://popboxstudio.com'].includes(apiUrl)) {
    throw new Error('NEXT_PUBLIC_API_BASE_URL must point to the backend origin.');
  }

  const supabase = resolveSupabasePublicConfig();
  requireHttpsOrigin(supabase.url, 'NEXT_PUBLIC_SUPABASE_URL');
  if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(supabase.publishableKey)) {
    throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key.');
  }

  if (process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() && !resolveGaMeasurementId()) {
    throw new Error('NEXT_PUBLIC_GA_MEASUREMENT_ID must be a valid GA4 measurement ID when configured.');
  }

  if (!workersCommit || !/^[a-f0-9]{40}$/i.test(workersCommit)) {
    throw new Error('Cloudflare production builds require the WORKERS_CI_COMMIT_SHA from Workers Builds.');
  }
}

const configuredSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL)
  : undefined;
const configuredSupabaseStorageBucket = getPublicEnvConfig().supabaseStorageBucket;

if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(configuredSupabaseStorageBucket)) {
  throw new Error('NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET must be a valid Supabase Storage bucket name.');
}

const supabaseProductImagePathname = (
  `/storage/v1/object/public/${configuredSupabaseStorageBucket}/products/**`
);

const supabaseImageOrigins = [
  { protocol: 'https' as const, hostname: 'bpclnekuanwtojarniyc.supabase.co', port: '' },
  ...(configuredSupabaseUrl && configuredSupabaseUrl.hostname !== 'bpclnekuanwtojarniyc.supabase.co'
    ? [{
      protocol: configuredSupabaseUrl.protocol === 'http:' ? 'http' as const : 'https' as const,
      hostname: configuredSupabaseUrl.hostname,
      port: configuredSupabaseUrl.port,
    }]
    : []),
];
// The local Supabase stack serves images from 127.0.0.1, which Next.js blocks unless allowed.
const isLocalSupabaseImageHost = Boolean(configuredSupabaseUrl && isLocalUrl(configuredSupabaseUrl.href));

if (sentryBuildExplicitlyEnabled && !hasRequiredSentryBuildEnv) {
  throw new Error(
    'Sentry production build integration requires SENTRY_ORG, SENTRY_PROJECT, and SENTRY_AUTH_TOKEN.',
  );
}

if (sentryBuildExplicitlyEnabled && !sentryRelease) {
  throw new Error('Sentry production builds require WORKERS_CI_COMMIT_SHA or SENTRY_RELEASE.');
}

const nextConfig: NextConfig = {
  agentRules: false,
  // Keeps Next.js from writing its own upgrade instructions into AGENTS.md.
  experimental: { agentUpgrade: false },
  env: isCloudflareProductionBuild && workersCommit
    ? { POPBOX_BUILD_COMMIT: workersCommit }
    : undefined,
  allowedDevOrigins: ['127.0.0.1'],
  distDir: process.env.NEXT_DIST_DIR?.trim() || '.next',
  htmlLimitedBots: /.*/,
  async redirects() {
    return [
      {
        source: '/home',
        destination: '/',
        permanent: true,
      },
      // Old addresses that Google still visits.
      {
        source: '/collections/blind-box',
        destination: '/collections/blind-boxes',
        permanent: true,
      },
      {
        source: '/products/ichiban-kuji-crayon-shin-chan-my-memory-collection',
        destination: '/products/ichiban-kuji-crayon-shin-chan-my-memories-collection',
        permanent: true,
      },
      {
        source: '/products/chiikawa-keychain-blindbox',
        destination: '/collections/chiikawa',
        permanent: true,
      },
      {
        source: '/products/sanrio-sugarbunnies-glitter-jewel-seals-sticker-sheet',
        destination: '/products/sanrio-sugarbunnies-glitter-jewel-sticker-sheet',
        permanent: true,
      },
      {
        source: '/products/sanrio-my-melody-pacifier-baby-series-plush-pendant',
        destination: '/products/sanrio-baby-plush-mascot-keychain',
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        // The backend sets its own headers on `/api`.
        source: '/((?!api/).*)',
        headers: [
          { key: 'Content-Security-Policy', value: 'frame-ancestors \'none\'' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/orders/:publicId',
          has: [
            {
              type: 'query',
              key: 'token',
              value: '(?<token>.*)',
            },
          ],
          missing: [
            {
              type: 'query',
              key: 'handoff',
            },
          ],
          destination: '/orders/:publicId/access?next=order&token=:token',
        },
        {
          source: '/orders/:publicId/tickets',
          has: [
            {
              type: 'query',
              key: 'token',
              value: '(?<token>.*)',
            },
          ],
          missing: [
            {
              type: 'query',
              key: 'handoff',
            },
          ],
          destination: '/orders/:publicId/access?next=tickets&token=:token',
        },
      ],
      afterFiles: [
        {
          source: '/api/:path*',
          destination: `${getPublicEnvConfig().apiBaseUrl}/api/:path*`,
        },
      ],
      fallback: [],
    };
  },
  images: {
    ...nextImageVariants,
    minimumCacheTTL: 2678400,
    remotePatterns: supabaseImageOrigins.map(({ protocol, hostname, port }) => ({
      protocol,
      hostname,
      ...(port ? { port } : {}),
      pathname: supabaseProductImagePathname,
    })),
    ...(isLocalSupabaseImageHost ? { dangerouslyAllowLocalIP: true } : {}),
  },
  typescript: {
    tsconfigPath: process.env.NEXT_TYPESCRIPT_CONFIG?.trim() || 'tsconfig.json',
  },
};

const sentryConfig = shouldApplySentryConfig
  ? withSentryConfig(nextConfig, {
    org: sentryOrg,
    project: sentryProject,
    authToken: sentryAuthToken,
    silent: !isCiBuild,
    sourcemaps: {
      disable: false,
    },
    release: sentryRelease
      ? {
        name: sentryRelease,
      }
      : undefined,
  })
  : nextConfig;

export default sentryConfig;
