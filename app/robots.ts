import type { MetadataRoute } from 'next';
import getPublicEnvConfig from '@/configs/public-env';
import { buildAbsoluteUrl } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/api/v1/merchant-center/products.xml$'],
      disallow: [
        '/admin',
        '/event',
        '/account',
        '/auth',
        '/api',
        '/cart',
        '/checkout',
        '/orders',
        '/search/results',
      ],
    },
    host: getPublicEnvConfig().siteUrl,
    sitemap: buildAbsoluteUrl('/sitemap.xml'),
  };
}
