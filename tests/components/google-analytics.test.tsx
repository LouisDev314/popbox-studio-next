import { fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GoogleAnalytics,
  OperationalAnalytics,
} from '@/components/analytics/google-analytics';
import { resetAnalyticsStateForTests } from '@/lib/analytics';

vi.mock('@vercel/analytics/next', () => ({
  Analytics: () => <div data-testid="vercel-analytics" />,
}));

vi.mock('@vercel/speed-insights/next', () => ({
  SpeedInsights: () => <div data-testid="speed-insights" />,
}));

const route = vi.hoisted(() => ({ pathname: '', search: '' }));

vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(route.search),
}));

vi.mock('next/script', () => ({
  default: ({ id, src }: { id: string; src: string }) => <div data-script-id={id} data-script-src={src} />,
}));

function navigateTo(pathname: string, search = '') {
  route.pathname = pathname;
  route.search = search;
  window.history.replaceState(null, '', search ? `${pathname}?${search}` : pathname);
}

/** Simulates a fresh document load on the given URL. */
function landOn(pathname: string, search = '') {
  navigateTo(pathname, search);
  resetAnalyticsStateForTests();
}

function getQueuedCommands() {
  return (window.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));
}

function getPageLocations() {
  return getQueuedCommands()
    .filter((entry) => entry[0] === 'event' && entry[1] === 'page_view')
    .map((entry) => (entry[2] as Record<string, unknown>).page_location);
}

describe('GoogleAnalytics', () => {
  beforeEach(() => {
    landOn('/checkout/success', 'session_id=private-stripe-session');
    window.localStorage.clear();
    delete window.__popboxGaInitialized;
    delete window.__popboxGaReady;
    delete window.__popboxGaStorefrontActive;
    delete window.gtag;
    window.dataLayer = [];
  });

  it('renders nothing before the persisted consent check can run', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const html = renderToString(
      <GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />,
    );

    expect(html).not.toContain('Analytics cookie preferences');
    expect(html).not.toContain('popbox-google-analytics');
    expect(getItem).not.toHaveBeenCalled();
  });

  it.each(['accepted', 'declined'] as const)('never displays the banner for stored %s consent', (consent) => {
    window.localStorage.setItem('popbox_analytics_consent', consent);
    render(<GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />);

    expect(screen.queryByRole('dialog', { name: 'Analytics cookie preferences' })).not.toBeInTheDocument();
  });

  it.each([null, 'invalid', 'legacy-value'])('displays the banner after hydrating %s stored consent', (consent) => {
    if (consent !== null) {
      window.localStorage.setItem('popbox_analytics_consent', consent);
    }

    render(<GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />);

    expect(screen.getByRole('dialog', { name: 'Analytics cookie preferences' })).toHaveTextContent(
      'If you choose Accept, Google Analytics uses cookies to help us understand how visitors use our storefront.',
    );
  });

  it('persists accepted consent, hides the banner immediately, and enables analytics', () => {
    const { container } = render(
      <GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));

    expect(window.localStorage.getItem('popbox_analytics_consent')).toBe('accepted');
    expect(screen.queryByRole('dialog', { name: 'Analytics cookie preferences' })).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-script-id="popbox-google-analytics"]')).toHaveLength(1);
    expect(getQueuedCommands()).toEqual(
      expect.arrayContaining([
        expect.arrayContaining(['config', 'G-N3TZG44VCT']),
        expect.arrayContaining(['event', 'page_view']),
      ]),
    );
  });

  it('persists declined consent and hides the banner immediately without enabling analytics', () => {
    const { container } = render(
      <GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));

    expect(window.localStorage.getItem('popbox_analytics_consent')).toBe('declined');
    expect(screen.queryByRole('dialog', { name: 'Analytics cookie preferences' })).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-script-id="popbox-google-analytics"]')).toHaveLength(0);
    expect(window.__popboxGaReady).not.toBe(true);
  });

  it.each(['accepted', 'declined'] as const)('does not flash the banner when remounted with %s consent', (consent) => {
    window.localStorage.setItem('popbox_analytics_consent', consent);

    const firstMount = render(<GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />);
    expect(screen.queryByRole('dialog', { name: 'Analytics cookie preferences' })).not.toBeInTheDocument();
    firstMount.unmount();

    render(<GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />);
    expect(screen.queryByRole('dialog', { name: 'Analytics cookie preferences' })).not.toBeInTheDocument();
  });

  it('keeps private checkout query parameters out of manual page-view payloads', () => {
    window.localStorage.setItem('popbox_analytics_consent', 'accepted');
    render(<GoogleAnalytics debugMode={true} measurementId="G-N3TZG44VCT" />);

    const pageView = getQueuedCommands().find((entry) => entry[0] === 'event' && entry[1] === 'page_view');

    expect(pageView?.[2]).toMatchObject({
      page_location: 'http://localhost:3000/checkout/success',
      page_path: '/checkout/success',
    });
    expect(JSON.stringify(pageView)).not.toContain('private-stripe-session');
  });

  it('credits campaign tags to the landing page view and not to later navigation', () => {
    window.localStorage.setItem('popbox_analytics_consent', 'accepted');
    landOn('/products', 'utm_source=instagram&utm_content=story&token=private-token');
    const { rerender } = render(<GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />);

    navigateTo('/products', 'utm_source=instagram&utm_content=story&token=private-token&type=kuji');
    rerender(<GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />);
    navigateTo('/cart');
    rerender(<GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />);

    expect(getPageLocations()).toEqual([
      'http://localhost:3000/products?utm_source=instagram&utm_content=story',
      'http://localhost:3000/products',
      'http://localhost:3000/cart',
    ]);
    expect(JSON.stringify(getQueuedCommands())).not.toContain('private-token');
  });

  it('sends nothing before consent, then credits the landing link even after navigating', () => {
    landOn('/', 'utm_source=tiktok&utm_campaign=rakkucon_holiday_2026');
    const { rerender } = render(<GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />);
    navigateTo('/products');
    rerender(<GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />);

    expect(window.dataLayer).toEqual([]);
    expect(JSON.stringify({ ...window.localStorage, ...window.sessionStorage })).not.toContain('utm_');

    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));

    expect(getPageLocations()).toEqual([
      'http://localhost:3000/products?utm_source=tiktok&utm_campaign=rakkucon_holiday_2026',
    ]);
  });

  it('never sends campaign tags when consent is declined', () => {
    landOn('/', 'utm_source=tiktok');
    render(<GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />);

    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));

    expect(window.dataLayer).toEqual([]);
  });

  it('deactivates GA4 when the storefront analytics lifecycle unmounts', () => {
    window.localStorage.setItem('popbox_analytics_consent', 'accepted');
    const { unmount } = render(
      <GoogleAnalytics debugMode={false} measurementId="G-N3TZG44VCT" />,
    );

    expect(window.__popboxGaStorefrontActive).toBe(true);
    unmount();

    expect(window.__popboxGaStorefrontActive).toBe(false);
    expect(window.__popboxGaReady).toBe(false);
  });

  it('keeps operational monitoring consent-aware without rendering another banner', () => {
    const { rerender } = render(<OperationalAnalytics />);

    expect(screen.queryByTestId('vercel-analytics')).not.toBeInTheDocument();
    expect(screen.queryByTestId('speed-insights')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    window.localStorage.setItem('popbox_analytics_consent', 'accepted');
    fireEvent(window, new Event('popbox:analytics-consent'));
    rerender(<OperationalAnalytics />);

    expect(screen.getByTestId('vercel-analytics')).toBeInTheDocument();
    expect(screen.getByTestId('speed-insights')).toBeInTheDocument();
  });
});
