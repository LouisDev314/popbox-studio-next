import type { CSSProperties } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';

/**
 * Back to front. x and y place the ticket's foot, which stays hidden inside the box.
 * When the tickets fan out, slide moves the outer feet inward so they still fit the opening.
 */
const TICKETS = [
  { x: '41%', y: '42.5%', rest: '-15deg', fan: '-44deg', slide: '26%' },
  { x: '56%', y: '41.5%', rest: '14deg', fan: '45deg', slide: '-40%' },
  { x: '46%', y: '41.5%', rest: '-5deg', fan: '-15deg', slide: '0%' },
  { x: '51%', y: '43%', rest: '6deg', fan: '15deg', slide: '-6%' },
];

/** The PopBox kuji box. Its tickets fan out when a mouse is over it. */
export function KujiTicketBox({ className }: { className?: string }) {
  return (
    <div className={cn('kuji-box relative', className)}>
      <Image
        src="/kuji-box-open.webp"
        alt="PopBox Studio Kuji box filled with tickets"
        width={820}
        height={1037}
        sizes="(max-width: 639px) 260px, (max-width: 1023px) 280px, 340px"
        className="h-auto w-full"
      />
      <div aria-hidden="true" className="kuji-box-mouth pointer-events-none absolute inset-0">
        {TICKETS.map((ticket) => (
          <Image
            key={ticket.x}
            src="/kuji-box-ticket-print.webp"
            alt=""
            width={320}
            height={624}
            sizes="90px"
            className="kuji-box-ticket"
            style={{
              left: ticket.x,
              bottom: `calc(100% - ${ticket.y})`,
              '--rest': ticket.rest,
              '--fan': ticket.fan,
              '--slide': ticket.slide,
            } as CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}
