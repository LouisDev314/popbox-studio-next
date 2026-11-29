import EventStorefront from '@/components/event/event-storefront';

export default async function EventProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <EventStorefront slug={slug} />;
}
