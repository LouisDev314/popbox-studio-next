import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LIST_KEY = '/products?sort=newest';

async function loadTrail() {
  vi.resetModules();
  return import('@/utils/product-cursor-trail');
}

describe('product cursor trail', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('remembers previous cursors across a reload of the module', async () => {
    const firstLoad = await loadTrail();
    firstLoad.rememberPreviousProductCursor(LIST_KEY, 'page-2', undefined);
    firstLoad.rememberPreviousProductCursor(LIST_KEY, 'page-3', 'page-2');

    const reloaded = await loadTrail();
    const snapshot = reloaded.getProductCursorTrailSnapshot();

    expect(reloaded.getPreviousProductCursor(snapshot, LIST_KEY, 'page-3')).toBe('page-2');
    expect(reloaded.getPreviousProductCursor(snapshot, LIST_KEY, 'page-2')).toBe(reloaded.FIRST_PAGE_CURSOR);
    expect(reloaded.getPreviousProductCursor(snapshot, LIST_KEY, undefined)).toBeUndefined();
  });

  it('ignores trails recorded for a different listing', async () => {
    const trail = await loadTrail();
    trail.rememberPreviousProductCursor(LIST_KEY, 'page-2', undefined);
    trail.rememberPreviousProductCursor('/products?sort=price-asc', 'other-2', undefined);

    const snapshot = trail.getProductCursorTrailSnapshot();

    expect(trail.getPreviousProductCursor(snapshot, LIST_KEY, 'page-2')).toBeUndefined();
    expect(trail.getPreviousProductCursor(snapshot, '/products?sort=price-asc', 'other-2')).toBe('');
  });

  it('keeps working in memory when session storage is unavailable', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    const trail = await loadTrail();
    const listener = vi.fn();
    trail.subscribeProductCursorTrail(listener);
    trail.rememberPreviousProductCursor(LIST_KEY, 'page-2', undefined);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(trail.getPreviousProductCursor(trail.getProductCursorTrailSnapshot(), LIST_KEY, 'page-2')).toBe('');
  });

  it('ignores malformed stored values', async () => {
    window.sessionStorage.setItem('popbox:product-cursor-trail', '{not json');
    const trail = await loadTrail();

    expect(trail.getPreviousProductCursor(trail.getProductCursorTrailSnapshot(), LIST_KEY, 'page-2')).toBeUndefined();
  });
});
