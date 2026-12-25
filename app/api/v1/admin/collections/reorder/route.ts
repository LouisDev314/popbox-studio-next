import { revalidatePath, revalidateTag } from 'next/cache';
import type { NextRequest } from 'next/server';
import { proxyAdminRequest } from '@/lib/api/proxy-admin-request';
import { PUBLIC_COLLECTIONS_CACHE_TAG } from '@/lib/api/public-cache-tags';

export const dynamic = 'force-dynamic';

export function PATCH(request: NextRequest) {
  return proxyAdminRequest(request, '/api/v1/admin/collections/reorder', () => {
    revalidateTag(PUBLIC_COLLECTIONS_CACHE_TAG, { expire: 0 });
    revalidatePath('/', 'layout');
  });
}
