'use client';

import TicketDrawing from '@/components/kuji/ticket-drawing';
import type { IGuestTicketView } from '@/interfaces/order';
import { getGuestOrderPath } from '../guest-order-routing';

export default function OrderTicketsPageClient(props: { initialViewData: IGuestTicketView; publicId: string }) {
  return <TicketDrawing {...props} orderHref={getGuestOrderPath(props.publicId)} />;
}
