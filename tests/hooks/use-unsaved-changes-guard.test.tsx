import Link from 'next/link';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { installBackButtonGuard } from '@/lib/unsaved-changes';

function Form({ isDirty }: { isDirty: boolean }) {
  useUnsavedChangesGuard(isDirty);
  return null;
}

function Page({ first = false, second = false }: { first?: boolean; second?: boolean }) {
  return (
    <>
      <Form isDirty={first} />
      <Form isDirty={second} />
      <Link href="/admin/orders">Orders</Link>
      <Link href="/admin/products/1#prizes">Prizes on this page</Link>
      <Link href="/admin/legal" target="_blank" rel="noreferrer">New tab</Link>
    </>
  );
}

function leavePage(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return !event.defaultPrevented;
}

describe('useUnsavedChangesGuard', () => {
  // jsdom cannot navigate, so stop every click that the guard lets through.
  const clicked = vi.fn((event: MouseEvent) => event.preventDefault());

  beforeEach(() => {
    clicked.mockClear();
    window.history.replaceState(null, '', '/admin/products/1');
    document.body.addEventListener('click', clicked);
  });

  afterEach(() => {
    document.body.removeEventListener('click', clicked);
    vi.restoreAllMocks();
  });

  it('stays out of the way while nothing has changed', () => {
    const confirm = vi.spyOn(window, 'confirm');
    render(<Page />);

    fireEvent.click(screen.getByRole('link', { name: 'Orders' }));

    expect(confirm).not.toHaveBeenCalled();
    expect(clicked).toHaveBeenCalledOnce();
    expect(leavePage()).toBe(true);
  });

  it('asks once before a link leaves the page, however many forms are unsaved', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<Page first second />);

    fireEvent.click(screen.getByRole('link', { name: 'Orders' }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenCalledWith('You have unsaved changes. Leave without saving them?');
    expect(clicked).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('link', { name: 'Orders' }));
    expect(clicked).toHaveBeenCalledOnce();
  });

  it('ignores links that keep the page open', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<Page first />);

    fireEvent.click(screen.getByRole('link', { name: 'Prizes on this page' }));
    fireEvent.click(screen.getByRole('link', { name: 'New tab' }));
    fireEvent.click(screen.getByRole('link', { name: 'Orders' }), { metaKey: true });

    expect(confirm).not.toHaveBeenCalled();
  });

  it('keeps guarding until every form is saved', () => {
    const { rerender } = render(<Page first second />);
    expect(leavePage()).toBe(false);

    rerender(<Page second />);
    expect(leavePage()).toBe(false);

    rerender(<Page />);
    expect(leavePage()).toBe(true);
  });

  it('puts the page back when the admin cancels the Back button', () => {
    // instrumentation-client.ts installs the guard before the router starts listening.
    installBackButtonGuard();
    const routerListener = vi.fn();
    window.addEventListener('popstate', routerListener);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<Page first />);

    window.history.replaceState(null, '', '/admin/products');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(confirm).toHaveBeenCalledOnce();
    expect(routerListener).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/admin/products/1');

    confirm.mockReturnValue(true);
    window.history.replaceState(null, '', '/admin/products');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(routerListener).toHaveBeenCalledOnce();
    expect(window.location.pathname).toBe('/admin/products');
    window.removeEventListener('popstate', routerListener);
  });
});
