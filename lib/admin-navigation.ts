import {
  CalendarDays,
  FileText,
  House,
  LayoutGrid,
  Megaphone,
  Package,
  Truck,
  ShoppingCart,
  Tags,
  type LucideIcon,
} from 'lucide-react';

export interface IAdminNavItem {
  group: 'Home' | 'Catalog' | 'Sales' | 'Content' | 'Settings';
  href: string;
  icon: LucideIcon;
  label: string;
  matches: (pathname: string) => boolean;
}

function matchesAdminPath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export const ADMIN_NAV_ITEMS: IAdminNavItem[] = [
  {
    label: 'Overview',
    href: '/admin',
    group: 'Home',
    icon: House,
    matches: (pathname) => pathname === '/admin',
  },
  {
    label: 'Products',
    href: '/admin/products',
    group: 'Catalog',
    icon: Package,
    matches: (pathname) => matchesAdminPath(pathname, '/admin/products'),
  },
  {
    label: 'Collections',
    href: '/admin/collections',
    group: 'Catalog',
    icon: LayoutGrid,
    matches: (pathname) => matchesAdminPath(pathname, '/admin/collections'),
  },
  {
    label: 'Tags',
    href: '/admin/tags',
    group: 'Catalog',
    icon: Tags,
    matches: (pathname) => matchesAdminPath(pathname, '/admin/tags'),
  },
  {
    label: 'Orders',
    href: '/admin/orders',
    group: 'Sales',
    icon: ShoppingCart,
    matches: (pathname) => matchesAdminPath(pathname, '/admin/orders'),
  },
  {
    label: 'Events',
    href: '/admin/events',
    group: 'Sales',
    icon: CalendarDays,
    matches: (pathname) => matchesAdminPath(pathname, '/admin/events'),
  },
  {
    label: 'Legal & FAQ',
    href: '/admin/legal',
    group: 'Content',
    icon: FileText,
    matches: (pathname) => matchesAdminPath(pathname, '/admin/legal'),
  },
  {
    label: 'Shipping',
    href: '/admin/settings/shipping',
    group: 'Settings',
    icon: Truck,
    matches: (pathname) => matchesAdminPath(pathname, '/admin/settings/shipping'),
  },
  {
    label: 'Store Banner',
    href: '/admin/settings/store-banner',
    group: 'Settings',
    icon: Megaphone,
    matches: (pathname) => matchesAdminPath(pathname, '/admin/settings/store-banner'),
  },
] as const;

export const ADMIN_NAV_GROUP_ORDER = ['Home', 'Catalog', 'Sales', 'Content', 'Settings'] as const;

export const ADMIN_SIDEBAR_WIDTH = 280;

export function getAdminNavGroups() {
  return ADMIN_NAV_GROUP_ORDER.map((group) => ({
    label: group,
    items: ADMIN_NAV_ITEMS.filter((item) => item.group === group),
  }));
}

export function isAdminNavItemActive(item: IAdminNavItem, pathname: string) {
  return item.matches(pathname);
}

export const ADMIN_STORE_LINK = '/';
