import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getVisitSource, rememberVisitSource, resetVisitSourceForTests } from '@/lib/visit-source';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Simulates a fresh document load. */
function landOn(url: string, { referrer = '', userAgent = 'Mozilla/5.0' } = {}) {
  window.history.replaceState(null, '', url);
  vi.spyOn(document, 'referrer', 'get').mockReturnValue(referrer);
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  resetVisitSourceForTests();
}

function visit(url: string, options?: Parameters<typeof landOn>[1]) {
  landOn(url, options);
  rememberVisitSource();
  return getVisitSource();
}

describe('visit source', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem('popbox_analytics_consent', 'accepted');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('reads campaign tags before the referrer and ignores private parameters', () => {
    expect(visit('/?utm_source=tiktok&utm_medium=social&utm_campaign=bio&token=private', { referrer: 'https://www.google.com/' }))
      .toEqual({ source: 'tiktok', medium: 'social', campaign: 'bio', content: null });
  });

  it('keeps only the host of the referring site', () => {
    expect(visit('/', { referrer: 'https://www.google.com/search?q=private' })).toEqual({ source: 'google.com' });
    expect(visit('/', { referrer: 'android-app://com.google.android.googlequicksearchbox/' }))
      .toEqual({ source: 'com.google.android.googlequicksearchbox' });
  });

  it('is direct when nothing is known', () => {
    expect(visit('/')).toEqual({ source: 'direct' });
  });

  it.each([
    'https://checkout.stripe.com/',
    'https://accounts.google.com/',
    'https://mail.google.com/',
    'https://example.supabase.co/auth/v1/verify',
    `${window.location.origin}/cart`,
  ])('keeps the earlier source when the shopper comes back through %s', (referrer) => {
    visit('/', { referrer: 'https://l.instagram.com/' });
    expect(visit('/checkout/success', { referrer })).toEqual({ source: 'l.instagram.com' });
  });

  it('credits the latest known source and keeps it through a later direct visit', () => {
    visit('/', { referrer: 'https://www.google.com/' });
    visit('/?utm_source=facebook');
    expect(visit('/')).toMatchObject({ source: 'facebook' });
  });

  it.each([
    ['Mozilla/5.0 (Linux; Android 16) Instagram 400.0', 'instagram'],
    ['Mozilla/5.0 (iPhone) musical_ly_40.0 BytedanceWebview', 'tiktok'],
    ['Mozilla/5.0 (iPhone) [FBAN/FBIOS;FBAV/500.0]', 'facebook'],
  ])('recognizes the in-app browser %s without replacing a tagged link', (userAgent, source) => {
    expect(visit('/', { userAgent })).toEqual({ source });
    visit('/?utm_source=tiktok&utm_campaign=bio', { userAgent });
    expect(visit('/', { userAgent })).toMatchObject({ source: 'tiktok', campaign: 'bio' });
  });

  it('forgets the source after 30 days', () => {
    vi.useFakeTimers();
    visit('/?utm_source=instagram');
    vi.advanceTimersByTime(29 * DAY_MS);
    expect(getVisitSource()).toMatchObject({ source: 'instagram' });
    vi.advanceTimersByTime(2 * DAY_MS);
    expect(getVisitSource()).toEqual({ source: 'direct' });
  });

  it.each([null, 'declined'])('shares nothing with %s consent', (consent) => {
    visit('/?utm_source=instagram');
    if (consent) window.localStorage.setItem('popbox_analytics_consent', consent);
    else window.localStorage.removeItem('popbox_analytics_consent');
    expect(getVisitSource()).toBeNull();
  });

  it('ignores a damaged saved value', () => {
    window.localStorage.setItem('popbox_visit_source', '{"savedAt":1');
    landOn('/');
    expect(getVisitSource()).toEqual({ source: 'direct' });
  });
});
