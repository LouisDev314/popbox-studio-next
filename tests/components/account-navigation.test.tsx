import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountNavigation, getAccountNavigationItem } from '@/components/account/account-navigation';

const navigationMock = vi.hoisted(() => ({ pathname: '/account' }));

vi.mock('next/navigation', () => ({
  usePathname: () => navigationMock.pathname,
}));

describe('account navigation labels', () => {
  beforeEach(() => {
    navigationMock.pathname = '/account';
  });

  it.each([
    ['/account', 'Profile'],
    ['/account/orders', 'Orders'],
    ['/account/orders/PBX-123', 'Orders'],
    ['/account/kuji', 'Kuji History'],
    ['/account/unknown', 'Profile'],
  ])('maps %s to %s', (pathname, label) => {
    expect(getAccountNavigationItem(pathname).label).toBe(label);
  });

  it('marks the section of a nested route as the current page', () => {
    navigationMock.pathname = '/account/orders/PBX-123';
    render(<AccountNavigation />);
    const nav = screen.getByRole('navigation', { name: 'Account' });

    expect(within(nav).getByRole('link', { name: 'Orders' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Profile' })).not.toHaveAttribute('aria-current');
    expect(within(nav).getAllByRole('link')).toHaveLength(3);
    expect(screen.queryByText('/account/orders/PBX-123')).not.toBeInTheDocument();
  });
});
