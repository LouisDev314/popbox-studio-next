import axios from 'axios';
import { NextRequest, NextResponse } from 'next/server';
import getPublicEnvConfig from '@/configs/public-env';
import {
  getGuestAccessFailedPath,
  getGuestOrderPath,
  getGuestTicketsPath,
  normalizeGuestAccessNext,
} from '../guest-order-routing';

type RouteContext = {
  params: Promise<{ publicId: string }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  const { publicId } = await context.params;
  const token = request.nextUrl.searchParams.get('token');
  // A rewritten request can retain the browser URL and its original query.
  const originalPage = /^\/orders\/[^/]+(?:\/(tickets))?\/?$/.exec(request.nextUrl.pathname);
  const nextTarget = normalizeGuestAccessNext(
    originalPage ? originalPage[1] ?? null : request.nextUrl.searchParams.get('next'),
  );

  const destinationPath =
    nextTarget === 'tickets' ? getGuestTicketsPath(publicId) : getGuestOrderPath(publicId);

  const failurePath = token
    ? getGuestAccessFailedPath(publicId, nextTarget)
    : destinationPath;

  if (!token) {
    return NextResponse.redirect(new URL(destinationPath, request.url));
  }

  const accessUrl = new URL(
    `/api/v1/orders/${encodeURIComponent(publicId)}/access`,
    getPublicEnvConfig().apiBaseUrl,
  );
  accessUrl.searchParams.set('token', token);

  try {
    const upstreamResponse = await axios.get(accessUrl.toString(), {
      // The Workers HTTP adapter combines multiple Set-Cookie headers.
      adapter: 'fetch',
      fetchOptions: { redirect: 'manual' },
      headers: request.headers.get('cookie')
        ? {
          Cookie: request.headers.get('cookie') as string,
        }
        : undefined,
      validateStatus: () => true,
    });

    const isSuccessfulAccess = upstreamResponse.status >= 200 && upstreamResponse.status < 400;

    const response = NextResponse.redirect(
      new URL(isSuccessfulAccess ? destinationPath : failurePath, request.url),
    );

    const setCookie = upstreamResponse.headers['set-cookie'];
    // The fetch adapter can return a string when the upstream sets one cookie.
    const cookies = typeof setCookie === 'string' ? [setCookie] : setCookie ?? [];
    for (const cookie of cookies) {
      response.headers.append('Set-Cookie', cookie);
    }

    return response;
  } catch {
    return NextResponse.redirect(new URL(failurePath, request.url));
  }
}
