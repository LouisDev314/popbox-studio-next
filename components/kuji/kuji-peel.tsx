import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface IKujiPeelProps {
  /** The printed top layer of the ticket. */
  children: ReactNode;
  /** What shows in the bottom-right corner once the top layer is peeled back. */
  underneath: ReactNode;
  className?: string;
}

/**
 * A kuji ticket with its bottom-right corner peeled up, like the real paper ones.
 * The size of the peel is the --peel custom property: raise it on hover to peel further.
 */
export function KujiPeel({ children, underneath, className }: IKujiPeelProps) {
  const gradientId = useId();

  return (
    <div className={cn('relative isolate', className)}>
      <div className="kuji-peel-sheet relative z-10 h-full w-full overflow-hidden rounded-[inherit]">
        {children}
      </div>
      <div className="absolute inset-px rounded-[inherit] -bg-linear-28 from-kuji-raspberry from-12% to-kuji-raspberry-deep to-30% text-kuji-ivory">
        {underneath}
      </div>
      <svg aria-hidden="true" className="kuji-peel-flap z-20" viewBox="0 0 160 143.8" preserveAspectRatio="none">
        <defs>
          <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="115" y1="71.9" x2="70.1" y2="0">
            <stop offset="0" stopColor="#e58ba3" />
            <stop offset="0.12" stopColor="#ffd0db" />
            <stop offset="0.34" stopColor="#fffaf7" />
            <stop offset="0.7" stopColor="#ffe6ec" />
            <stop offset="1" stopColor="#ffc6d3" />
          </linearGradient>
        </defs>
        <path fill={`url(#${gradientId})`} d="M160 43.8Q120 29 79.5 4.6Q69.5 -1 66.4 9.6Q47 78 0 143.8Z" />
      </svg>
    </div>
  );
}
