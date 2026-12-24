import { TicketPrint } from '@/components/kuji/ticket-reveal-card';
import { cn } from '@/lib/utils';

interface IAccountTicketProps {
  id: string;
  isRevealing: boolean;
  onReveal: () => void;
  productName: string;
}

/** An unrevealed ticket in the same tile as a revealed prize, so the prize lands exactly where its ticket was. */
export function AccountTicket({ id, isRevealing, onReveal, productName }: IAccountTicketProps) {
  return (
    <button
      id={id}
      type="button"
      aria-label={`Reveal ticket for ${productName}`}
      disabled={isRevealing}
      onClick={onReveal}
      className="group flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-[1.15rem] border border-border/60 bg-card shadow-sm transition-all duration-300 ease-out hover:border-primary/35 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-default"
    >
      <span className="flex aspect-square w-full grow items-center justify-center bg-kuji-sakura/15 p-2.5">
        <span
          className={cn(
            '@container block aspect-[1200/615] w-full rounded-lg [filter:drop-shadow(0_5px_7px_rgba(110,30,60,0.2))]',
            isRevealing ? '[--peel:34cqw]' : '[--peel:26cqw] group-hover:[--peel:30cqw] group-focus-visible:[--peel:30cqw]',
          )}
        >
          <TicketPrint imageSizes="(max-width: 639px) 42vw, (max-width: 1023px) 29vw, 190px" />
        </span>
      </span>
      <span className="block w-full p-2.5 text-center text-sm font-semibold leading-5 text-primary-strong sm:p-3">
        {isRevealing ? 'Revealing…' : (
          <>
            <span className="pointer-fine:hidden">Tap to reveal</span>
            <span className="hidden pointer-fine:inline">Click to reveal</span>
          </>
        )}
      </span>
    </button>
  );
}
