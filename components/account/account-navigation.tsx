'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const accountItems = [
  { href: '/account', label: 'Profile' },
  { href: '/account/orders', label: 'Orders' },
  { href: '/account/kuji', label: 'Kuji History' },
] as const;

export function getAccountNavigationItem(pathname: string) {
  if (pathname === '/account/orders' || pathname.startsWith('/account/orders/')) return accountItems[1];
  if (pathname === '/account/kuji' || pathname.startsWith('/account/kuji/')) return accountItems[2];
  return accountItems[0];
}

// One link list: a segmented control below lg, a sticky sidebar from lg up.
export function AccountNavigation() {
  const activeHref = getAccountNavigationItem(usePathname()).href;

  return (
    <nav aria-label="Account" className="mb-8 lg:mb-0">
      <div className="flex gap-1 rounded-full bg-muted p-1 lg:sticky lg:top-28 lg:block lg:space-y-1 lg:rounded-none lg:border-r lg:border-border/70 lg:bg-transparent lg:p-0 lg:pr-6">
        {accountItems.map((item) => {
          const isActive = item.href === activeHref;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex h-10 flex-1 items-center justify-center whitespace-nowrap rounded-full px-3 text-sm font-medium transition-[color,background-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-auto lg:justify-start lg:rounded-lg lg:py-2.5',
                isActive
                  ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(25,28,30,0.06),0_4px_12px_-4px_rgba(25,28,30,0.08)] lg:bg-muted lg:shadow-none'
                  : 'text-muted-foreground hover:text-foreground lg:hover:bg-muted/60',
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
