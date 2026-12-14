import { cn } from '@/lib/utils';

interface ISoldOutOverlayProps {
  className?: string;
}

export function SoldOutOverlay(props: ISoldOutOverlayProps) {
  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-0 flex items-center justify-center bg-black/60',
        props.className,
      )}
    >
      <span className="text-sm font-semibold uppercase tracking-wide text-white sm:text-base">
        Sold out
      </span>
    </div>
  );
}
