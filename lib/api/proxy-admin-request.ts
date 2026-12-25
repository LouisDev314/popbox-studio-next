import 'server-only';

import axios from 'axios';
import { type NextRequest, NextResponse } from 'next/server';
import { serverApiClient } from '@/lib/api/server-client';

/** Passes an admin request on to the backend. `onSuccess` refreshes the cached pages that the change affects. */
export async function proxyAdminRequest(request: NextRequest, path: string, onSuccess?: () => void) {
  try {
    const { data, status } = await serverApiClient.request({
      data: request.method === 'GET' ? undefined : await request.json(),
      headers: { Authorization: request.headers.get('authorization') },
      method: request.method,
      timeout: 15_000,
      url: path,
    });

    onSuccess?.();
    return NextResponse.json(data, { status });
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      return NextResponse.json(error.response.data, { status: error.response.status });
    }

    return NextResponse.json(
      {
        code: 502,
        success: false,
        message: 'Unable to reach the product service.',
        data: null,
      },
      { status: 502 },
    );
  }
}
