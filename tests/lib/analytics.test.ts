import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IOrderDetail } from '@/interfaces/order';
import {
  centsToCad,
  deactivateGoogleAnalytics,
  initializeGoogleAnalytics,
  mapProductToGaItem,
  resetAnalyticsStateForTests,
  trackAddToCart,
  trackPageView,
  trackPurchaseOnce,
  trackSearch,
  trackViewItemList,
} from '@/lib/analytics';
import { createCartProduct, createProductCard } from '@/tests/fixtures';

function createOrder(overrides: Partial<IOrderDetail> = {}): IOrderDetail {
  return {
    id: 'internal-order-id',
    publicId: 'PBX-ANALYTICS-1',
    status: 'paid',
    attention: null,
    currency: 'CAD',
    subtotalCents: 10000,
    discountCents: 0,
    taxCents: 500,
    shippingCents: 1200,
    totalCents: 11700,
    placedAt: '2026-07-12T12:00:00.000Z',
    paidAt: '2026-07-12T12:01:00.000Z',
    cancelledAt: null,
    refundedAt: null,
    shippingAddress: { postalCode: 'T1A 1A1' },
    billingAddress: null,
    customer: {
      id: 'customer-id',
      email: 'private@example.com',
      firstName: 'Private',
      lastName: 'Customer',
      phone: '555-555-5555',
    },
    shipment: null,
    tickets: [],
    items: [
      {
        id: 'internal-order-item-id',
        productId: 'product-1',
        productName: 'Kuji Ticket',
        productType: 'kuji',
        unitPriceCents: 5000,
        quantity: 2,
        lineTotalCents: 10000,
        metadata: { unrevealedPrize: 'Secret A Prize' },
        imageUrl: null,
        imageAltText: null,
      },
    ],
    ...overrides,
  };
}

function getEventCalls() {
  return vi.mocked(window.gtag!).mock.calls.filter(([command]) => command === 'event');
}

function getPageLocations() {
  return getEventCalls().map((call) => (call[2] as Record<string, unknown>).page_location);
}

/** Simulates a fresh document load on the given URL. */
function landOn(url: string) {
  window.history.replaceState(null, '', url);
  resetAnalyticsStateForTests();
}

describe('GA4 analytics helpers', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete window.__popboxGaInitialized;
    window.__popboxGaReady = true;
    window.__popboxGaStorefrontActive = true;
    window.dataLayer = [];
    window.gtag = vi.fn();
    landOn('/');
  });

  it('converts valid cents to exact CAD decimal values and rejects malformed values', () => {
    expect(centsToCad(4999)).toBe(49.99);
    expect(centsToCad(0)).toBe(0);
    expect(centsToCad(-1)).toBeNull();
    expect(centsToCad(Number.NaN)).toBeNull();
  });

  it('maps standard and Kuji products without fabricating private prize data', () => {
    const standardItem = mapProductToGaItem(createProductCard(), 2);
    const kujiItem = mapProductToGaItem(createProductCard({
      id: 'kuji-1',
      productType: 'kuji',
      name: 'Kuji Tickets',
    }), 3);

    expect(standardItem).toMatchObject({
      item_category: 'Standard Product',
      price: 49.99,
      quantity: 2,
      currency: 'CAD',
    });
    expect(standardItem).not.toHaveProperty('item_variant');
    expect(kujiItem).toMatchObject({
      item_category: 'Ichiban Kuji',
      item_variant: 'Ticket',
      quantity: 3,
    });
    expect(JSON.stringify(kujiItem)).not.toContain('prize');
  });

  it('builds one ordered product-list event rather than one event per card', () => {
    const products = [
      createProductCard({ id: 'product-1', name: 'First' }),
      createProductCard({ id: 'product-2', name: 'Second' }),
    ];

    expect(trackViewItemList(products, { id: 'catalog', name: 'Catalog' })).toBe(true);
    expect(getEventCalls()).toHaveLength(1);
    expect(getEventCalls()[0]?.[2]).toMatchObject({
      item_list_id: 'catalog',
      item_list_name: 'Catalog',
      items: [
        expect.objectContaining({ item_id: 'product-1', index: 0 }),
        expect.objectContaining({ item_id: 'product-2', index: 1 }),
      ],
    });
  });

  it('tracks committed safe searches and rejects likely PII or private tokens', () => {
    expect(trackSearch('  dragon   ball  ')).toBe(true);
    expect(trackSearch('customer@example.com')).toBe(false);
    expect(trackSearch('session abcdefghijklmnopqrstuvwxyz123456')).toBe(false);
    expect(getEventCalls()).toHaveLength(1);
    expect(getEventCalls()[0]?.[2]).toEqual({ search_term: 'dragon ball' });
  });

  it('sets safe URL defaults before queuing configuration once', () => {
    delete window.__popboxGaReady;
    delete window.gtag;
    const referrer = vi.spyOn(document, 'referrer', 'get')
      .mockReturnValue(`${window.location.origin}/cart?token=private-referrer`);

    try {
      initializeGoogleAnalytics('G-N3TZG44VCT', true);
      initializeGoogleAnalytics('G-N3TZG44VCT', true);
    } finally {
      referrer.mockRestore();
    }

    const commands = (window.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));
    expect(commands).toHaveLength(3);
    expect(Object.prototype.toString.call(window.dataLayer?.[0])).toBe('[object Arguments]');
    expect(commands[1]).toEqual(['set', {
      page_location: `${window.location.origin}${window.location.pathname}`,
      page_referrer: `${window.location.origin}/cart`,
    }]);
    expect(commands[2]).toEqual([
      'config',
      'G-N3TZG44VCT',
      expect.objectContaining({
        allow_ad_personalization_signals: false,
        allow_google_signals: false,
        debug_mode: true,
        send_page_view: false,
      }),
    ]);
  });

  it('refreshes URL defaults on navigation and removes order references from page views', () => {
    const referrer = vi.spyOn(document, 'referrer', 'get')
      .mockReturnValue('https://example.com/private-referrer?token=private-token');

    try {
      expect(trackPageView('/orders/private-order/tickets')).toBe(true);
    } finally {
      referrer.mockRestore();
    }

    const pageLocation = `${window.location.origin}/orders/:order/tickets`;
    expect(window.gtag).toHaveBeenNthCalledWith(1, 'set', {
      page_location: pageLocation,
      page_referrer: 'https://example.com',
    });
    expect(window.gtag).toHaveBeenNthCalledWith(2, 'event', 'page_view', expect.objectContaining({
      page_location: pageLocation,
      page_path: '/orders/:order/tickets',
    }));
  });

  it('does not credit the payment page as the source of an order', () => {
    const referrer = vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://checkout.stripe.com/');

    try {
      delete window.__popboxGaReady;
      delete window.gtag;
      initializeGoogleAnalytics('G-N3TZG44VCT', false);
      expect(Array.from(window.dataLayer?.[1] as ArrayLike<unknown>)).toEqual([
        'set', expect.objectContaining({ ignore_referrer: true }),
      ]);

      window.gtag = vi.fn();
      trackPageView('/checkout/success');
      expect(getEventCalls()[0]?.[2]).toMatchObject({ ignore_referrer: true });

      referrer.mockReturnValue('https://www.google.com/');
      trackPageView('/');
      expect(getEventCalls()[1]?.[2]).not.toHaveProperty('ignore_referrer');
    } finally {
      referrer.mockRestore();
    }
  });

  it('keeps the five campaign tags and drops every other query parameter and hash', () => {
    landOn('/products?utm_source=instagram&token=private-token&utm_medium=social&email=private%40example.com'
      + '&utm_campaign=rakkucon_holiday_2026&utm_content=story&utm_term=kuji&utm_id=42&fbclid=private-click#private-hash');

    expect(trackPageView('/products')).toBe(true);

    const pageLocation = `${window.location.origin}/products?utm_source=instagram&utm_medium=social`
      + '&utm_campaign=rakkucon_holiday_2026&utm_content=story&utm_term=kuji';
    expect(window.gtag).toHaveBeenNthCalledWith(1, 'set', expect.objectContaining({ page_location: pageLocation }));
    expect(getPageLocations()).toEqual([pageLocation]);
    expect(getEventCalls()[0]?.[2]).toMatchObject({ page_path: '/products' });
  });

  it('includes campaign tags in the URL defaults set before configuration', () => {
    delete window.__popboxGaReady;
    delete window.gtag;
    landOn('/?utm_source=tiktok&session_id=private-session');

    initializeGoogleAnalytics('G-N3TZG44VCT', false);

    const commands = (window.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));
    expect(commands[1]).toEqual(['set', expect.objectContaining({
      page_location: `${window.location.origin}/?utm_source=tiktok`,
    })]);
  });

  it('sends campaign tags with the landing page view only', () => {
    landOn('/products?utm_source=facebook&utm_content=first_comment');

    trackPageView('/products');
    // The tagged URL is still in the address bar, as it is after filtering or going back.
    trackPageView('/products');
    trackPageView('/cart');

    expect(getPageLocations()).toEqual([
      `${window.location.origin}/products?utm_source=facebook&utm_content=first_comment`,
      `${window.location.origin}/products`,
      `${window.location.origin}/cart`,
    ]);
    expect(window.gtag).toHaveBeenLastCalledWith('event', 'page_view', expect.anything());
    expect(vi.mocked(window.gtag!).mock.calls.at(-2)).toEqual(['set', expect.objectContaining({
      page_location: `${window.location.origin}/cart`,
    })]);
  });

  it('keeps campaign tags for the first page view that analytics accepts', () => {
    landOn('/?utm_source=instagram');
    window.__popboxGaReady = false;
    expect(trackPageView('/')).toBe(false);

    window.history.replaceState(null, '', '/products');
    window.__popboxGaReady = true;
    expect(trackPageView('/products')).toBe(true);

    expect(getPageLocations()).toEqual([`${window.location.origin}/products?utm_source=instagram`]);
  });

  it('still redacts order references and private parameters on tagged order links', () => {
    landOn('/orders/PBX-PRIVATE-1/tickets?token=private-token&utm_source=email');

    trackPageView('/orders/PBX-PRIVATE-1/tickets');

    expect(getPageLocations()).toEqual([`${window.location.origin}/orders/:order/tickets?utm_source=email`]);
    expect(JSON.stringify(vi.mocked(window.gtag!).mock.calls)).not.toMatch(/PBX-PRIVATE-1|private-token/);
  });

  it.each([
    ['no query', '/products'],
    ['only other parameters', '/products?type=kuji&session_id=private-session'],
    ['blank tags', '/products?utm_source=&utm_medium=%20'],
    ['a tag over 100 characters', `/products?utm_campaign=${'a'.repeat(101)}`],
    ['a tag over 100 characters once encoded', `/products?utm_campaign=${encodeURIComponent('賞'.repeat(12))}`],
  ])('sends a bare page location with %s', (_case, url) => {
    landOn(url);

    trackPageView('/products');

    expect(getPageLocations()).toEqual([`${window.location.origin}/products`]);
  });

  it('keeps a 100-character tag and safely re-encodes its value', () => {
    const campaign = 'a'.repeat(100);
    landOn(`/products?utm_campaign=${campaign}&utm_content=story%26token%3Dx`);

    trackPageView('/products');

    expect(getPageLocations()).toEqual([
      `${window.location.origin}/products?utm_campaign=${campaign}&utm_content=story%26token%3Dx`,
    ]);
  });

  it('blocks admin page views and ecommerce events after the storefront layout deactivates GA4', () => {
    initializeGoogleAnalytics('G-N3TZG44VCT', false);
    deactivateGoogleAnalytics();

    expect(trackPageView('/admin')).toBe(false);
    expect(trackAddToCart(createCartProduct(), 1)).toBe(false);
    expect(getEventCalls()).toHaveLength(0);
  });

  it('does not record unpaid or incomplete orders as purchases', () => {
    expect(trackPurchaseOnce(createOrder({ paidAt: null, status: 'pending_payment' }))).toBe(false);
    expect(getEventCalls()).toHaveLength(0);
  });

  it('records paid-needs-attention orders because payment was received', () => {
    expect(trackPurchaseOnce(createOrder({ status: 'paid_needs_attention' }))).toBe(true);
    expect(getEventCalls()).toHaveLength(1);
  });

  it('records a finalized paid purchase exactly once across rerenders and refresh storage', () => {
    const order = createOrder();

    expect(trackPurchaseOnce(order)).toBe(true);
    expect(trackPurchaseOnce(order)).toBe(false);
    resetAnalyticsStateForTests();
    expect(trackPurchaseOnce(order)).toBe(false);

    expect(getEventCalls()).toHaveLength(1);
    expect(getEventCalls()[0]?.[2]).toEqual({
      transaction_id: 'PBX-ANALYTICS-1',
      currency: 'CAD',
      value: 117,
      tax: 5,
      shipping: 12,
      items: [
        {
          item_id: 'product-1',
          item_name: 'Kuji Ticket',
          item_category: 'Ichiban Kuji',
          item_variant: 'Ticket',
          price: 50,
          quantity: 2,
          currency: 'CAD',
        },
      ],
    });

    const serializedPayload = JSON.stringify(getEventCalls()[0]);
    expect(serializedPayload).not.toContain('private@example.com');
    expect(serializedPayload).not.toContain('T1A 1A1');
    expect(serializedPayload).not.toContain('internal-order-id');
    expect(serializedPayload).not.toContain('Secret A Prize');
  });

  it('never lets analytics failures break the commerce flow', () => {
    window.gtag = vi.fn(() => {
      throw new Error('analytics unavailable');
    });

    expect(() => trackPurchaseOnce(createOrder())).not.toThrow();
    expect(trackPurchaseOnce(createOrder())).toBe(false);
  });
});
