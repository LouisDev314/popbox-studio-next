import { getPublicCollectionPages, getPublicTagPageGroups } from '@/lib/api/public-collection-pages';
import { getPublicShippingSettings } from '@/lib/api/public-storefront';
import { buildLlmsText } from '@/lib/llms-text';

export const dynamic = 'force-static';
export const revalidate = 3600;

export async function GET() {
  // Let a failed rebuild reject, so the last good version stays up.
  const [collections, tagPages, shipping] = await Promise.all([
    getPublicCollectionPages(),
    getPublicTagPageGroups(),
    getPublicShippingSettings(),
  ]);

  return new Response(buildLlmsText({ collections, shipping, tagPages }), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
