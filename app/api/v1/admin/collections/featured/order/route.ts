import { revalidatePath } from 'next/cache';
import type { NextRequest } from 'next/server';
import { proxyAdminRequest } from '@/lib/api/proxy-admin-request';

const FEATURED_ORDER_PATH = '/api/v1/admin/collections/featured/order';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return proxyAdminRequest(request, FEATURED_ORDER_PATH);
}

export function PUT(request: NextRequest) {
  return proxyAdminRequest(request, FEATURED_ORDER_PATH, () => {
    revalidatePath('/');
    revalidatePath('/collections/featured');
  });
}
