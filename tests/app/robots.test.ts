import { describe, expect, it } from 'vitest';
import robots from '@/app/robots';

describe('robots', () => {
  it('allows public pages and only the exact Merchant Center path within API routes', () => {
    const config = robots();
    const rules = config.rules as Exclude<typeof config.rules, undefined>;

    expect(rules).toMatchObject({
      userAgent: '*',
      allow: ['/', '/api/v1/merchant-center/products.xml$'],
      disallow: expect.arrayContaining([
        '/admin',
        '/api',
        '/cart',
        '/checkout',
        '/orders',
        '/search/results',
      ]),
    });
    expect(config.sitemap).toBe('http://localhost:3001/sitemap.xml');
    expect(config.host).toBe('http://localhost:3001');
  });
});
