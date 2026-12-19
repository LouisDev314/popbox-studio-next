import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface IAdminRowsSkeletonProps {
  className?: string;
  label?: string;
  rows?: number;
}

function AdminSkeletonRow() {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Skeleton className="h-9 w-9 shrink-0 rounded-[12px]" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-3.5 w-2/5 rounded-full" />
        <Skeleton className="h-3 w-1/4 rounded-full" />
      </div>
      <Skeleton className="hidden h-3 w-16 rounded-full sm:block" />
      <Skeleton className="h-5 w-16 rounded-full" />
    </div>
  );
}

/** Rows only, for content that already sits inside a card (infinite-scroll "load more", nested lists). */
export function AdminRowsSkeleton({ className, label = 'Loading', rows = 3 }: IAdminRowsSkeletonProps) {
  return (
    <div role="status" aria-label={label} className={cn('divide-y divide-[#f1ebe1]', className)}>
      {Array.from({ length: rows }).map((_, index) => (
        <AdminSkeletonRow key={index} />
      ))}
    </div>
  );
}

/** A full list card: header strip plus rows. */
export function AdminListSkeleton({ className, label = 'Loading', rows = 8 }: IAdminRowsSkeletonProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn('overflow-hidden rounded-[20px] border border-[#ece4d8] bg-white', className)}
    >
      <div className="border-b border-[#f1ebe1] px-4 py-3">
        <Skeleton className="h-3 w-full rounded-full" />
      </div>
      <div className="divide-y divide-[#f1ebe1]">
        {Array.from({ length: rows }).map((_, index) => (
          <AdminSkeletonRow key={index} />
        ))}
      </div>
    </div>
  );
}

function AdminCardSkeleton(props: { lines: number }) {
  return (
    <div className="space-y-4 rounded-[20px] border border-[#ece4d8] bg-white p-5">
      <Skeleton className="h-5 w-1/3 rounded-full" />
      {Array.from({ length: props.lines }).map((_, index) => (
        <div key={index} className="space-y-2">
          <Skeleton className="h-3 w-24 rounded-full" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}

/** A detail/editor page: title, actions and a main + side column of cards. */
export function AdminDetailSkeleton({ className, label = 'Loading' }: Omit<IAdminRowsSkeletonProps, 'rows'>) {
  return (
    <div role="status" aria-label={label} className={cn('space-y-6', className)}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-3">
          <Skeleton className="h-3 w-24 rounded-full" />
          <Skeleton className="h-8 w-64 max-w-full rounded-xl" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-full" />
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <AdminCardSkeleton lines={3} />
          <AdminCardSkeleton lines={2} />
        </div>
        <AdminCardSkeleton lines={3} />
      </div>
    </div>
  );
}

/** Shown while the admin session resolves: sidebar shell plus a list page. */
export function AdminShellSkeleton() {
  return (
    <div role="status" aria-label="Loading admin" className="min-h-screen bg-[#f6f3ec]">
      <div className="fixed inset-y-0 left-0 hidden w-[280px] flex-col border-r border-[#e4dccf] bg-[#f3efe6] md:flex">
        <div className="border-b border-[#e4dccf] px-4 pb-4 pt-5">
          <Skeleton className="h-10 w-40 rounded-[1.25rem]" />
        </div>
        <div className="flex-1 space-y-5 px-3.5 py-5">
          {[4, 3, 2].map((count, groupIndex) => (
            <div key={groupIndex} className="space-y-2.5">
              <Skeleton className="mx-2.5 h-2.5 w-20 rounded-full" />
              {Array.from({ length: count }).map((_, index) => (
                <Skeleton key={index} className="h-10 w-full rounded-xl" />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="md:hidden">
        <Skeleton className="fixed left-4 top-4 h-10 w-10 rounded-xl" />
      </div>
      <div className="min-w-0 px-4 pb-6 pt-[4.5rem] sm:px-6 sm:pt-20 md:py-6 md:pl-[calc(280px+1.5rem)] lg:py-8 lg:pl-[calc(280px+2rem)] lg:pr-8">
        <div className="space-y-5">
          <Skeleton className="h-9 w-48 rounded-xl" />
          <AdminListSkeleton rows={8} label="Loading page" />
        </div>
      </div>
    </div>
  );
}
