import type { Metadata } from 'next';
import { ConfirmEmailAlert } from '@/components/storefront/email-alert-link';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Confirm Your Email',
  description: 'Manage your PopBox Studio email alerts.',
  path: '/subscribe/confirm',
  noIndex: true,
});

type PageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function ConfirmEmailAlertPage(props: PageProps) {
  const { token } = await props.searchParams;

  return <ConfirmEmailAlert token={typeof token === 'string' ? token : ''} />;
}
