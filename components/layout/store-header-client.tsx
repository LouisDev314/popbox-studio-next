'use client';

import { Suspense, type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown, Heart, Search, ShoppingBag } from 'lucide-react';
import { CartDrawer } from '@/components/cart/cart-drawer';
import { BrandLogo } from '@/components/layout/brand-logo';
import { HeaderSpacer } from '@/components/layout/header-spacer';
import { MobileMenuPanel } from '@/components/layout/mobile-menu-panel';
import { MobileNavOverlay } from '@/components/layout/mobile-nav-overlay';
import { MobileSearchPanel } from '@/components/layout/mobile-search-panel';
import { StorefrontBanner } from '@/components/layout/store-banner';
import {
  PRIMARY_NAV_ITEMS,
  FEATURED_NAV_HREF,
  getActiveTopLevelNavKey,
  IStoreCollectionNavItem,
  isStoreNavItemActive,
} from '@/components/layout/store-navigation';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { WishlistDrawer } from '@/components/wishlist/wishlist-drawer';
import QueryConfigs from '@/configs/api/query-config';
import { useCartStore } from '@/hooks/use-cart';
import { useCheckoutUiStore } from '@/hooks/use-checkout-ui';
import { useCheckoutRestoreGuard } from '@/hooks/use-checkout-restore-guard';
import useCustomizeQuery from '@/hooks/use-customize-query';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useMobileNavbarVisibility } from '@/hooks/use-mobile-navbar-visibility';
import { useWishlistStore } from '@/hooks/use-wishlist';
import { type IProductSuggestion, IProductSuggestionResponse } from '@/interfaces/product';
import type { IStoreBannerSettings } from '@/interfaces/settings';
import { trackSearch } from '@/lib/analytics';
import { formatQuantity } from '@/lib/format-quantity';
import { FLY_TARGET_REQUEST_EVENT } from '@/lib/ui/fly-to-target';
import { cn } from '@/lib/utils';
import { AUTOCOMPLETE_DEBOUNCE_MS, getSearchQueryState } from '@/utils/search';
import { AccountHeaderAction } from '@/components/layout/account-header-action';

type TMobilePanel = 'menu' | 'search' | null;

const WISHLIST_BUTTON_ID = 'store-wishlist-trigger';
const MOBILE_CART_BUTTON_ID = 'store-mobile-cart-trigger';
const MOBILE_MENU_BUTTON_ID = 'store-mobile-menu-trigger';
const MOBILE_SEARCH_BUTTON_ID = 'store-mobile-search-trigger';
const MOBILE_SEARCH_INPUT_ID = 'store-mobile-search-input';
const COLLECTIONS_MENU_TRIGGER_ID = 'store-collections-menu-trigger';
const FLY_TARGET_HEADER_REVEAL_MS = 900;
const FALLBACK_HEADER_HEIGHT = 65;
const NO_SEARCH_PARAMS = new URLSearchParams();
// Header controls are sized in px: with enlarged text they must still fit one row on a phone.
const HEADER_CONTROL_CLASS_NAME =
  'relative inline-flex size-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';
const HEADER_ACTION_CLASS_NAME = cn(
  HEADER_CONTROL_CLASS_NAME,
  'text-muted-foreground xl:size-auto xl:border xl:border-border xl:p-2',
);

interface IStoreHeaderActionsProps {
  isCartOpen: boolean;
  isWishlistOpen: boolean;
  hasCartHydrated: boolean;
  hasWishlistHydrated: boolean;
  isAccountMenuOpen: boolean;
  isMenuOpen: boolean;
  isSearchOpen: boolean;
  onAccountMenuOpenChange: (isOpen: boolean) => void;
  onCartOpen: () => void;
  onMenuToggle: () => void;
  onSearchToggle: () => void;
  onWishlistOpen: () => void;
  searchParams: URLSearchParams;
  totalItems: number;
  totalWishlistItems: number;
}

interface IStoreHeaderClientProps {
  collectionNavItems: IStoreCollectionNavItem[];
  initialBanner?: IStoreBannerSettings | null;
}

function getDesktopNavItemClassName(isActive: boolean, isTrigger = false) {
  return cn(
    'relative inline-flex h-9 items-center px-3 py-2 text-sm font-medium tracking-tight whitespace-nowrap transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 after:absolute after:right-3 after:bottom-1 after:left-3 after:h-0.5 after:origin-center after:rounded-full after:bg-primary after:transition-transform after:duration-200 after:content-[""]',
    isActive
      ? 'text-foreground after:scale-x-100'
      : 'text-muted-foreground after:scale-x-0 hover:text-foreground hover:after:scale-x-100',
    isTrigger &&
      (isActive
        ? 'data-popup-open:rounded-full data-popup-open:bg-muted/55 data-popup-open:text-foreground data-popup-open:after:scale-x-100 data-open:rounded-full data-open:bg-muted/55 data-open:text-foreground data-open:after:scale-x-100 data-open:focus:text-foreground'
        : 'data-popup-open:rounded-full data-popup-open:bg-muted/55 data-popup-open:text-foreground data-popup-open:after:scale-x-100 data-open:rounded-full data-open:bg-muted/55 data-open:text-foreground data-open:after:scale-x-100 data-open:focus:text-foreground'),
  );
}

function StoreHeaderActions(props: IStoreHeaderActionsProps) {
  return (
    <div className="flex shrink-0 items-center gap-[8px]">
      <button
        id={MOBILE_SEARCH_BUTTON_ID}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={props.isSearchOpen}
        aria-label={props.isSearchOpen ? 'Close search' : 'Open search'}
        className={cn(
          HEADER_ACTION_CLASS_NAME,
          props.isSearchOpen ? 'bg-accent text-foreground' : 'bg-background',
        )}
        onClick={props.onSearchToggle}
      >
        <Search className="h-5 w-5" />
      </button>

      <button
        id={WISHLIST_BUTTON_ID}
        type="button"
        data-fly-target="wishlist"
        aria-haspopup="dialog"
        aria-expanded={props.isWishlistOpen}
        className={cn(HEADER_ACTION_CLASS_NAME, 'bg-background')}
        onClick={props.onWishlistOpen}
      >
        <span className="sr-only">Open wishlist</span>
        <Heart className="h-5 w-5" />
        {props.hasWishlistHydrated && props.totalWishlistItems > 0 ? (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {formatQuantity(props.totalWishlistItems)}
          </span>
        ) : null}
      </button>

      <button
        id={MOBILE_CART_BUTTON_ID}
        type="button"
        data-fly-target="cart"
        aria-haspopup="dialog"
        aria-expanded={props.isCartOpen}
        className={cn(HEADER_ACTION_CLASS_NAME, 'bg-background')}
        onClick={props.onCartOpen}
      >
        <span className="sr-only">Open cart</span>
        <ShoppingBag className="h-5 w-5" />
        {props.hasCartHydrated && props.totalItems > 0 ? (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
            {formatQuantity(props.totalItems)}
          </span>
        ) : null}
      </button>

      <AccountHeaderAction
        isMenuOpen={props.isAccountMenuOpen}
        onMenuOpenChange={props.onAccountMenuOpenChange}
        searchParams={props.searchParams}
      />

      <button
        id={MOBILE_MENU_BUTTON_ID}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={props.isMenuOpen}
        aria-label={props.isMenuOpen ? 'Close menu' : 'Open menu'}
        className={cn(
          HEADER_CONTROL_CLASS_NAME,
          'text-foreground xl:hidden',
          props.isMenuOpen ? 'bg-accent' : 'bg-background',
        )}
        onClick={props.onMenuToggle}
      >
        <span className="sr-only">{props.isMenuOpen ? 'Close menu' : 'Open menu'}</span>
        <span className="relative block h-4 w-5">
          <span
            className={cn(
              'absolute left-0 top-[4px] h-[1.5px] w-5 rounded-full bg-current transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
              props.isMenuOpen ? 'top-[7px] rotate-45' : '',
            )}
          />
          <span
            className={cn(
              'absolute left-0 top-[11px] h-[1.5px] w-5 rounded-full bg-current transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
              props.isMenuOpen ? 'top-[7px] -rotate-45' : '',
            )}
          />
        </span>
      </button>
    </div>
  );
}

function StoreHeaderContent(props: IStoreHeaderClientProps & { searchParams: URLSearchParams }) {
  useCheckoutRestoreGuard();

  const router = useRouter();
  const pathname = usePathname();
  const { searchParams } = props;
  const isMobileNavbarVisible = useMobileNavbarVisibility();
  const cartItems = useCartStore((state) => state.items);
  const hasCartHydrated = useCartStore((state) => state.hasHydrated);
  const wishlistItems = useWishlistStore((state) => state.items);
  const hasWishlistHydrated = useWishlistStore((state) => state.hasHydrated);
  const checkoutSuccessCleanupSessionId = useCheckoutUiStore((state) => state.checkoutSuccessCleanupSessionId);

  const [activeMobilePanel, setActiveMobilePanel] = useState<TMobilePanel>(null);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCollectionsMenuOpen, setIsCollectionsMenuOpen] = useState(false);
  const [isFlyTargetHeaderVisible, setIsFlyTargetHeaderVisible] = useState(false);
  const [measuredHeaderHeight, setMeasuredHeaderHeight] = useState<number | null>(null);
  const [isWishlistOpen, setIsWishlistOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const flyTargetHeaderRevealTimeoutRef = useRef<number | null>(null);
  // Set when the search panel closes because a search or suggestion opened a new page.
  const isClosingForNavigationRef = useRef(false);

  const debouncedSearchQuery = useDebouncedValue(searchQuery.trim(), AUTOCOMPLETE_DEBOUNCE_MS);
  const shouldFetchAutocomplete =
    activeMobilePanel === 'search' && getSearchQueryState(debouncedSearchQuery) === 'ready';

  const { data: autocompleteResponse, isError: isAutocompleteError, isPending: isAutocompletePending } =
    useCustomizeQuery<IProductSuggestionResponse>({
      queryKey: ['search', 'autocomplete', debouncedSearchQuery],
      queryFn: () => QueryConfigs.fetchAutocomplete(debouncedSearchQuery),
      enabled: shouldFetchAutocomplete,
      retry: false,
      staleTime: 60 * 1000,
      refetchOnWindowFocus: false,
    });

  const totalItems = cartItems.reduce((accumulator, item) => accumulator + item.quantity, 0);
  const totalWishlistItems = wishlistItems.length;
  const isMenuOpen = activeMobilePanel === 'menu';
  const isSearchOpen = activeMobilePanel === 'search';
  const shouldShowMobileNavbar =
    activeMobilePanel !== null ||
    isCartOpen ||
    isWishlistOpen ||
    isFlyTargetHeaderVisible ||
    isMobileNavbarVisible;
  const autocompleteData = shouldFetchAutocomplete ? autocompleteResponse?.data?.data : undefined;
  const autocompleteSuggestions = autocompleteData?.items ?? [];
  const activeTopLevelNavKey = getActiveTopLevelNavKey(pathname, searchParams);
  const checkoutSuccessSessionId = pathname === '/checkout/success' ? searchParams.get('session_id') : null;
  const shouldHideForCheckoutSuccessCleanup = Boolean(
    checkoutSuccessSessionId && checkoutSuccessCleanupSessionId !== checkoutSuccessSessionId,
  );
  const desktopNavItems = PRIMARY_NAV_ITEMS.map((item) => ({
    key: item.key,
    href: item.href,
    label: item.label,
    isActive: activeTopLevelNavKey === item.key,
  }));
  const isCollectionsActive = activeTopLevelNavKey === 'collections';
  const collectionMenuItems = props.collectionNavItems.filter((item) => item.href !== FEATURED_NAV_HREF);
  const routeKey = `${pathname}?${searchParams.toString()}`;

  useEffect(() => {
    let isCurrentRoute = true;

    queueMicrotask(() => {
      if (!isCurrentRoute) {
        return;
      }

      setActiveMobilePanel(null);
      setIsAccountMenuOpen(false);
      setIsCartOpen(false);
      setIsCollectionsMenuOpen(false);
      setIsWishlistOpen(false);
      setSearchQuery('');
    });

    return () => {
      isCurrentRoute = false;
    };
  }, [routeKey]);

  useEffect(() => {
    if (!isSearchOpen) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      const inputElement = document.getElementById(MOBILE_SEARCH_INPUT_ID);
      if (inputElement instanceof HTMLInputElement) {
        inputElement.focus();
        inputElement.select();
      }
    }, 80);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [isSearchOpen]);

  useEffect(() => {
    const handleFlyTargetRequest = () => {
      if (flyTargetHeaderRevealTimeoutRef.current !== null) {
        window.clearTimeout(flyTargetHeaderRevealTimeoutRef.current);
      }

      setIsFlyTargetHeaderVisible(true);
      flyTargetHeaderRevealTimeoutRef.current = window.setTimeout(() => {
        flyTargetHeaderRevealTimeoutRef.current = null;
        setIsFlyTargetHeaderVisible(false);
      }, FLY_TARGET_HEADER_REVEAL_MS);
    };

    window.addEventListener(FLY_TARGET_REQUEST_EVENT, handleFlyTargetRequest);

    return () => {
      window.removeEventListener(FLY_TARGET_REQUEST_EVENT, handleFlyTargetRequest);

      if (flyTargetHeaderRevealTimeoutRef.current !== null) {
        window.clearTimeout(flyTargetHeaderRevealTimeoutRef.current);
        flyTargetHeaderRevealTimeoutRef.current = null;
      }
    };
  }, [flyTargetHeaderRevealTimeoutRef]);

  const closeMobilePanel = useCallback(() => {
    if (activeMobilePanel === 'search') {
      setSearchQuery('');
    }

    setActiveMobilePanel(null);
  }, [activeMobilePanel]);

  const navigateWithMobileClose = (href: string) => {
    // The shopper is going to a new page, so focus must not jump back to the header search button.
    isClosingForNavigationRef.current = true;
    setActiveMobilePanel(null);
    setSearchQuery('');
    router.push(href);
  };

  const handleMobilePanelToggle = (panel: Exclude<TMobilePanel, null>) => {
    const nextPanel = activeMobilePanel === panel ? null : panel;

    if (activeMobilePanel === 'search' && nextPanel !== 'search') {
      setSearchQuery('');
    }

    setActiveMobilePanel(nextPanel);
  };

  const handleMobileMenuNavigate = () => {
    isClosingForNavigationRef.current = true;
    setActiveMobilePanel(null);
  };

  // Read once per close: Esc or an outside click still hands focus back to the button that opened the panel.
  const shouldRestorePanelFocus = useCallback(() => {
    const isClosingForNavigation = isClosingForNavigationRef.current;
    isClosingForNavigationRef.current = false;
    return !isClosingForNavigation;
  }, []);

  const submitSearch = () => {
    const trimmedQuery = searchQuery.trim();
    // The panel already asks for more characters, so a short query stays put.
    if (getSearchQueryState(trimmedQuery) !== 'ready') {
      return;
    }

    trackSearch(trimmedQuery);
    navigateWithMobileClose(`/search/results?q=${encodeURIComponent(trimmedQuery)}`);
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitSearch();
  };

  const handleSuggestionSelect = (suggestion: IProductSuggestion) => {
    navigateWithMobileClose(`/products/${suggestion.slug}`);
  };

  const handleCartOpen = () => {
    if (activeMobilePanel === 'search') {
      setSearchQuery('');
    }

    setActiveMobilePanel(null);
    setIsWishlistOpen(false);
    setIsCartOpen(true);
  };

  const handleWishlistOpen = () => {
    if (activeMobilePanel === 'search') {
      setSearchQuery('');
    }

    setActiveMobilePanel(null);
    setIsCartOpen(false);
    setIsWishlistOpen(true);
  };

  const measureHeader = useCallback((header: HTMLElement | null) => {
    if (!header) return;

    const updateHeight = () => setMeasuredHeaderHeight(header.offsetHeight || FALLBACK_HEADER_HEIGHT);
    updateHeight();

    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(updateHeight);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  if (shouldHideForCheckoutSuccessCleanup) {
    return null;
  }

  return (
    <>
      <header
        ref={measureHeader}
        className={cn(
          'fixed inset-x-0 top-0 z-50 w-full border-b border-border/60 bg-background transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
          shouldShowMobileNavbar ? 'translate-y-0' : '-translate-y-full',
          // A keyboard user tabbing into a scrolled-away header must be able to see where focus went.
          'focus-within:translate-y-0',
          'shadow-sm',
        )}
      >
        <StorefrontBanner initialBanner={props.initialBanner} />
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex h-[64px] items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-5 xl:gap-8">
              <Link
                href="/"
                aria-label="PopBox Studio"
                className="inline-flex h-10 min-w-0 shrink-0 items-center justify-center gap-1 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <BrandLogo variant="nav" className="max-sm:size-[64px]" />
                <span
                  aria-hidden="true"
                  className="hidden min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-base font-bold tracking-tight text-primary sm:inline-block sm:text-lg"
                >
                  PopBox <span className="text-foreground">Studio</span>
                </span>
                <span className="sr-only">PopBox Studio</span>
              </Link>
              <nav className="hidden shrink-0 flex-nowrap items-center gap-2 xl:flex" aria-label="Primary">
                {desktopNavItems.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={item.isActive ? 'page' : undefined}
                    className={getDesktopNavItemClassName(item.isActive)}
                  >
                    <span className={cn(item.isActive && 'font-semibold')}>{item.label}</span>
                  </Link>
                ))}
                {collectionMenuItems.length > 0 ? (
                  <DropdownMenu
                    defaultTriggerId={COLLECTIONS_MENU_TRIGGER_ID}
                    open={isCollectionsMenuOpen}
                    onOpenChange={setIsCollectionsMenuOpen}
                  >
                    <DropdownMenuTrigger
                      id={COLLECTIONS_MENU_TRIGGER_ID}
                      aria-current={isCollectionsActive ? 'page' : undefined}
                      className={cn(
                        getDesktopNavItemClassName(isCollectionsActive, true),
                        'gap-1 bg-transparent hover:bg-transparent focus-visible:bg-transparent data-popup-open:bg-muted/55 data-open:bg-muted/55 data-open:focus-visible:bg-muted/55',
                      )}
                    >
                      <span className={cn(isCollectionsActive && 'font-semibold')}>All Collections</span>
                      <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 data-[popup-open]:rotate-180 data-[open]:rotate-180" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      sideOffset={10}
                      className="max-h-[min(70vh,24rem)] w-64 overflow-y-auto rounded-2xl p-1.5"
                    >
                      {collectionMenuItems.map((item) => {
                        const isActive = isStoreNavItemActive(pathname, searchParams, item.href);

                        return (
                          <DropdownMenuItem
                            key={item.href}
                            className={cn(
                              'rounded-xl px-3 py-2.5 mb-1 text-sm font-medium text-foreground',
                              isActive && 'bg-accent text-foreground',
                            )}
                            render={<Link href={item.href} aria-current={isActive ? 'page' : undefined} />}
                          >
                            {item.label}
                          </DropdownMenuItem>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </nav>
            </div>

            <StoreHeaderActions
              hasCartHydrated={hasCartHydrated}
              hasWishlistHydrated={hasWishlistHydrated}
              isAccountMenuOpen={isAccountMenuOpen}
              isCartOpen={isCartOpen}
              isWishlistOpen={isWishlistOpen}
              isMenuOpen={isMenuOpen}
              isSearchOpen={isSearchOpen}
              onAccountMenuOpenChange={setIsAccountMenuOpen}
              onCartOpen={handleCartOpen}
              onMenuToggle={() => handleMobilePanelToggle('menu')}
              onSearchToggle={() => handleMobilePanelToggle('search')}
              onWishlistOpen={handleWishlistOpen}
              searchParams={searchParams}
              totalItems={totalItems}
              totalWishlistItems={totalWishlistItems}
            />
          </div>
        </div>
      </header>

      <HeaderSpacer banner={props.initialBanner} measuredHeight={measuredHeaderHeight} />

      <MobileNavOverlay
        ariaLabel="Search PopBox Studio products"
        headerHeight={measuredHeaderHeight}
        initialFocusId={MOBILE_SEARCH_INPUT_ID}
        isOpen={isSearchOpen}
        onClose={closeMobilePanel}
        restoreFocusId={MOBILE_SEARCH_BUTTON_ID}
        shouldRestoreFocus={shouldRestorePanelFocus}
      >
        <MobileSearchPanel
          autocompleteSuggestions={autocompleteSuggestions}
          collectionLinks={collectionMenuItems}
          isAutocompleteError={isAutocompleteError}
          isAutocompletePending={isAutocompletePending}
          onNavigate={navigateWithMobileClose}
          onSeeAllResults={submitSearch}
          onSearchQueryChange={setSearchQuery}
          onSearchSubmit={handleSearchSubmit}
          onSuggestionSelect={handleSuggestionSelect}
          searchInputId={MOBILE_SEARCH_INPUT_ID}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
        />
      </MobileNavOverlay>

      <MobileNavOverlay
        ariaLabel="Store navigation menu"
        headerHeight={measuredHeaderHeight}
        isOpen={isMenuOpen}
        onClose={closeMobilePanel}
        containerClassName="xl:hidden"
        panelClassName="bottom-0"
        restoreFocusId={MOBILE_MENU_BUTTON_ID}
        shouldRestoreFocus={shouldRestorePanelFocus}
      >
        <MobileMenuPanel
          collectionNavItems={props.collectionNavItems}
          isOpen={isMenuOpen}
          onNavigate={handleMobileMenuNavigate}
          searchParams={searchParams}
        />
      </MobileNavOverlay>

      <WishlistDrawer
        isOpen={isWishlistOpen}
        onClose={() => setIsWishlistOpen(false)}
        triggerButtonId={WISHLIST_BUTTON_ID}
      />
      <CartDrawer isOpen={isCartOpen} onClose={() => setIsCartOpen(false)} triggerButtonId={MOBILE_CART_BUTTON_ID} />
    </>
  );
}

function StoreHeaderWithSearchParams(props: IStoreHeaderClientProps) {
  return <StoreHeaderContent {...props} searchParams={useSearchParams()} />;
}

/** A prebuilt page can't know its query string, so its HTML carries the header without one. */
export function StoreHeaderClient(props: IStoreHeaderClientProps) {
  return (
    <Suspense fallback={<StoreHeaderContent {...props} searchParams={NO_SEARCH_PARAMS} />}>
      <StoreHeaderWithSearchParams {...props} />
    </Suspense>
  );
}
