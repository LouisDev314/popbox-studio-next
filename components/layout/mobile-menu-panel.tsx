'use client';

import { type CSSProperties } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { useCustomerAuth } from '@/components/auth/customer-auth-provider';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { buildSignInHref, validateInternalNext } from '@/lib/auth/redirects';
import {
  FEATURED_NAV_HREF,
  getActiveTopLevelNavKey,
  IStoreCollectionNavItem,
  PRIMARY_NAV_ITEMS,
  isStoreNavItemActive,
} from '@/components/layout/store-navigation';
import { cn } from '@/lib/utils';
import { useHasHydrated } from '@/hooks/use-has-hydrated';

interface IMobileMenuPanelProps {
  collectionNavItems: IStoreCollectionNavItem[];
  isOpen: boolean;
  onNavigate: () => void;
  searchParams: URLSearchParams;
}

export function MobileMenuPanel(props: IMobileMenuPanelProps) {
  const pathname = usePathname();
  const { searchParams } = props;
  const auth = useCustomerAuth();
  const hasHydrated = useHasHydrated();
  const activeTopLevelNavKey = getActiveTopLevelNavKey(pathname, searchParams);
  const collectionMenuItems = props.collectionNavItems.filter((item) => item.href !== FEATURED_NAV_HREF);
  const query = searchParams.toString();
  const currentPath = validateInternalNext(`${pathname}${query ? `?${query}` : ''}`, '/');

  const handleSignOut = async () => {
    await auth.signOut();
    props.onNavigate();
    window.location.reload();
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-4">
        <div className="space-y-5">
          <div className="space-y-1">
            {PRIMARY_NAV_ITEMS.map((item, index) => {
              const isActive = activeTopLevelNavKey === item.key;
              const itemStyle: CSSProperties = {
                transitionDelay: props.isOpen ? `${index * 55}ms` : '0ms',
              };

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  style={itemStyle}
                  className={cn(
                    'flex min-h-11 items-center justify-between gap-3 rounded-2xl px-3 py-2.5 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                    props.isOpen ? 'translate-y-0 opacity-100' : 'translate-y-5 opacity-0',
                    isActive
                      ? 'bg-accent text-primary-strong'
                      : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                  )}
                  onClick={props.onNavigate}
                >
                  <span className="min-w-0 text-sm font-medium leading-snug break-words">
                    {item.label}
                  </span>
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                </Link>
              );
            })}
          </div>

          {collectionMenuItems.length > 0 ? (
            <div className="space-y-3 border-t border-border/60 pt-4">
              <p className="ml-2 text-xs uppercase tracking-wider text-muted-foreground">
                All Collections
              </p>
              <div className="space-y-2">
                {collectionMenuItems.map((item, index) => {
                  const isActive = isStoreNavItemActive(pathname, searchParams, item.href);
                  const itemStyle: CSSProperties = {
                    transitionDelay: props.isOpen
                      ? `${(PRIMARY_NAV_ITEMS.length + index) * 55}ms`
                      : '0ms',
                  };

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={isActive ? 'page' : undefined}
                      style={itemStyle}
                      className={cn(
                        'flex min-h-11 items-center justify-between gap-3 rounded-2xl px-3 py-2.5 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                        props.isOpen ? 'translate-y-0 opacity-100' : 'translate-y-5 opacity-0',
                        isActive
                          ? 'bg-accent text-primary-strong'
                          : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                      )}
                      onClick={props.onNavigate}
                    >
                      <span className="min-w-0 text-sm font-medium leading-snug break-words">
                        {item.label}
                      </span>
                      <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                    </Link>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="space-y-2 border-t border-border/60 pt-4">
            <p className="ml-2 text-xs uppercase tracking-wider text-muted-foreground">Account</p>
            {!hasHydrated || auth.status === 'resolving' ? (
              <div className="space-y-2 px-2" aria-busy="true" aria-label="Checking account status">
                <Skeleton className="h-11 w-full rounded-full" />
                <Skeleton className="h-11 w-4/5 rounded-full" />
              </div>
            ) : null}
            {hasHydrated && auth.status === 'signedOut' ? (
              <Button asChild className="w-full">
                <Link href={buildSignInHref(currentPath)} onClick={props.onNavigate}>
                  Sign in / Create account
                </Link>
              </Button>
            ) : null}
            {hasHydrated && (auth.status === 'conflict' || auth.status === 'unavailable') ? (
              <div className="space-y-2">
                <Button asChild className="w-full">
                  <Link href="/account" onClick={props.onNavigate}>Account Help</Link>
                </Button>
                <Button type="button" variant="ghost" className="w-full text-destructive" onClick={handleSignOut}>
                  Sign Out
                </Button>
              </div>
            ) : null}
            {hasHydrated && auth.status === 'customer' ? (
              <div className="space-y-1">
                {[
                  ['/account/orders', 'My Orders'],
                  ['/account/kuji', 'Kuji History'],
                  ['/account', 'Profile'],
                ].map(([href, label]) => (
                  <Link
                    key={href}
                    href={href}
                    className="flex rounded-xl px-4 py-3 text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={props.onNavigate}
                  >
                    {label}
                  </Link>
                ))}
                <button
                  type="button"
                  className="flex w-full rounded-xl px-4 py-3 text-left text-sm font-medium text-destructive hover:bg-destructive/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={handleSignOut}
                >
                  Sign Out
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </nav>
    </div>
  );
}
