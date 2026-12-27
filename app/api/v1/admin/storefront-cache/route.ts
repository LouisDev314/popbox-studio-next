import { revalidateTag } from 'next/cache';
import { NextRequest } from 'next/server';
import { proxyAdminRequest } from '@/lib/api/proxy-admin-request';
import { PUBLIC_STORE_DATA_CACHE_TAG } from '@/lib/api/public-cache-tags';

export const dynamic = 'force-dynamic';

/** Clears the store's saved product, listing, shipping and policy data. `api/interceptors.ts` calls it after an admin save. */
export function POST(request: NextRequest) {
  // Only the backend knows who is an admin, so a small admin read has to succeed first.
  const adminCheck = new NextRequest(request.url, { headers: request.headers });

  return proxyAdminRequest(adminCheck, '/api/v1/admin/settings/store-banner', () => {
    revalidateTag(PUBLIC_STORE_DATA_CACHE_TAG, { expire: 0 });
  });
}
