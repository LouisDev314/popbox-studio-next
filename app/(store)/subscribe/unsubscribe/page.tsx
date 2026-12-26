import type { Metadata } from 'next';
import { UnsubscribeEmailAlerts } from '@/components/storefront/email-alert-link';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Unsubscribe From Email Alerts',
  description: 'Manage your PopBox Studio email alerts.',
  path: '/subscribe/unsubscribe',
  noIndex: true,
});

type PageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function UnsubscribeEmailAlertsPage(props: PageProps) {
  const { token } = await props.searchParams;

  return <UnsubscribeEmailAlerts token={typeof token === 'string' ? token : ''} />;
}
