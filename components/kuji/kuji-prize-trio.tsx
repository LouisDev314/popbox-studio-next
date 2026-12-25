import Image from 'next/image';

interface IKujiPrizeTrioProps {
  alt: string;
  priority?: boolean;
  sizes: string;
}

const PRIZE_LABELS = ['Prize A', 'Prize B', 'Prize C'];

/** Three real prizes from one Kuji, each standing on its tier, to show how prize tiers work. */
export function KujiPrizeTrio({ alt, priority = false, sizes }: IKujiPrizeTrioProps) {
  return (
    <div>
      <div className="relative">
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 grid h-[62%] grid-cols-3 gap-2 sm:gap-2.5">
          {PRIZE_LABELS.map((label) => (
            <div key={label} className="kuji-waves rounded-xl" />
          ))}
        </div>
        <Image
          src="/kuji-prizes-abc.webp"
          alt={alt}
          width={1200}
          height={560}
          sizes={sizes}
          priority={priority}
          fetchPriority={priority ? 'high' : undefined}
          className="relative h-auto w-full px-1 pb-1.5"
        />
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs font-semibold text-primary-strong sm:gap-2.5 sm:text-sm">
        {PRIZE_LABELS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </div>
  );
}
