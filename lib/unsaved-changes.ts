export const LEAVE_MESSAGE = 'You have unsaved changes. Leave without saving them?';

let guardedPage: { url: string; state: unknown } | null = null;

/** The page to stay on when the Back button is pressed, or null when nothing is unsaved. */
export function setGuardedPage(page: { url: string; state: unknown } | null) {
  guardedPage = page;
}

function handlePopState(event: PopStateEvent) {
  if (!guardedPage || window.location.href === guardedPage.url || window.confirm(LEAVE_MESSAGE)) return;

  // The browser has already gone back: staying means putting this page's entry back
  // before the Next.js router reacts.
  event.stopImmediatePropagation();
  window.history.pushState(guardedPage.state, '', guardedPage.url);
}

/**
 * Browsers call popstate listeners in the order they were added, so this has to run from
 * instrumentation-client.ts, before the Next.js router adds its own.
 */
export function installBackButtonGuard() {
  window.addEventListener('popstate', handlePopState);
}
