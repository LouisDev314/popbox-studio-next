import EventDrawing from '@/components/event/event-drawing';

export default async function EventDrawPage({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params;
  return <EventDrawing publicId={publicId} />;
}
