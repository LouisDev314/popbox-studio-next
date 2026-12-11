// The product list API only returns forward (keyset) cursors, so the cursor of
// the previous page is remembered client-side. Keeping it in sessionStorage lets
// the "Previous" link survive a page refresh in the same tab.
const STORAGE_KEY = 'popbox:product-cursor-trail';

export const FIRST_PAGE_CURSOR = '';

interface IProductCursorTrail {
  listKey: string;
  previousByCursor: Record<string, string>;
}

const listeners = new Set<() => void>();
let memorySnapshot: string | null | undefined;

function readStoredSnapshot(): string | null {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function parseTrail(snapshot: string | null): IProductCursorTrail | null {
  if (!snapshot) {
    return null;
  }

  try {
    const value: unknown = JSON.parse(snapshot);

    if (
      typeof value === 'object'
      && value !== null
      && 'listKey' in value
      && typeof value.listKey === 'string'
      && 'previousByCursor' in value
      && typeof value.previousByCursor === 'object'
      && value.previousByCursor !== null
    ) {
      return {
        listKey: value.listKey,
        previousByCursor: value.previousByCursor as Record<string, string>,
      };
    }
  } catch {
    // Ignore malformed values and start a fresh trail.
  }

  return null;
}

export function subscribeProductCursorTrail(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function getProductCursorTrailSnapshot(): string | null {
  if (memorySnapshot === undefined) {
    memorySnapshot = readStoredSnapshot();
  }

  return memorySnapshot;
}

export function getProductCursorTrailServerSnapshot(): string | null {
  return null;
}

export function getPreviousProductCursor(
  snapshot: string | null,
  listKey: string,
  cursor: string | undefined,
): string | undefined {
  if (!cursor) {
    return undefined;
  }

  const trail = parseTrail(snapshot);

  if (!trail || trail.listKey !== listKey) {
    return undefined;
  }

  const previousCursor = trail.previousByCursor[cursor];

  return typeof previousCursor === 'string' ? previousCursor : undefined;
}

export function rememberPreviousProductCursor(
  listKey: string,
  nextCursor: string,
  currentCursor: string | undefined,
) {
  const currentTrail = parseTrail(getProductCursorTrailSnapshot());
  const previousByCursor = currentTrail?.listKey === listKey ? currentTrail.previousByCursor : {};
  const nextTrail: IProductCursorTrail = {
    listKey,
    previousByCursor: {
      ...previousByCursor,
      [nextCursor]: currentCursor ?? FIRST_PAGE_CURSOR,
    },
  };

  memorySnapshot = JSON.stringify(nextTrail);

  try {
    window.sessionStorage.setItem(STORAGE_KEY, memorySnapshot);
  } catch {
    // Keep pagination usable in memory when storage is unavailable.
  }

  listeners.forEach((listener) => listener());
}
