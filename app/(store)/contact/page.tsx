import type { Metadata } from 'next';
import ContactPageClient from './contact-page-client';
import { createPageMetadata } from '@/lib/seo';

export const metadata: Metadata = createPageMetadata({
  title: 'Contact',
  description:
    'Contact PopBox Studio for order support, shipping questions, product requests, and general inquiries about our anime collectibles store.',
  path: '/contact',
});

type ContactPageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

// `?series=` comes from a search with no results ("Request this series"), so the request is half written.
export default async function ContactPage(props: ContactPageProps) {
  const { series } = await props.searchParams;
  const requestedSeries = (Array.isArray(series) ? series[0] : series)?.trim().slice(0, 100) ?? '';

  return <ContactPageClient initialRequestedSeries={requestedSeries} />;
}
