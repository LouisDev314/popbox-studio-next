'use client';

import { useEffect } from 'react';
import { LEAVE_MESSAGE, setGuardedPage } from '@/lib/unsaved-changes';

// A page can hold several forms, so they share one set of listeners and one prompt.
const dirtyForms = new Set<symbol>();
let stopGuarding: (() => void) | null = null;

function isPageChange(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;

  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
  if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return false;

  // Links to other sites unload the page, which beforeunload already covers.
  return link.origin === window.location.origin
    && `${link.pathname}${link.search}` !== `${window.location.pathname}${window.location.search}`;
}

function startGuarding(): () => void {
  const handleBeforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
  };

  const handleClick = (event: MouseEvent) => {
    if (isPageChange(event) && !window.confirm(LEAVE_MESSAGE)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  window.addEventListener('beforeunload', handleBeforeUnload);
  setGuardedPage({ url: window.location.href, state: window.history.state });
  document.addEventListener('click', handleClick, true);

  return () => {
    window.removeEventListener('beforeunload', handleBeforeUnload);
    setGuardedPage(null);
    document.removeEventListener('click', handleClick, true);
  };
}

/** Asks before a link, the Back button, a reload or closing the tab throws away unsaved edits. */
export function useUnsavedChangesGuard(isDirty: boolean) {
  useEffect(() => {
    if (!isDirty) return undefined;

    const form = Symbol('dirty-form');
    dirtyForms.add(form);
    stopGuarding ??= startGuarding();

    return () => {
      dirtyForms.delete(form);
      if (dirtyForms.size > 0) return;
      stopGuarding?.();
      stopGuarding = null;
    };
  }, [isDirty]);
}
