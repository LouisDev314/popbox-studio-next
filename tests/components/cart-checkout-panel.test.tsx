import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { webcrypto } from 'node:crypto';
import {
  http,
  HttpResponse,
} from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

const publicEnvMock = vi.hoisted(() => ({
  googleMapsApiKey: '',
}));
const analyticsMocks = vi.hoisted(() => ({
  trackAddToCart: vi.fn(),
  trackBeginCheckout: vi.fn(),
  trackRemoveFromCart: vi.fn(),
}));

vi.mock('@/lib/analytics', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/analytics')>(),
  ...analyticsMocks,
}));

vi.mock('@/configs/public-env', () => ({
  default: () => ({
    apiBaseUrl: 'http://localhost:3000',
    googleMapsApiKey: publicEnvMock.googleMapsApiKey,
    isSiteOpen: true,
    siteUrl: 'http://localhost:3001',
    stripePublishableKey: '',
    supabasePublishableKey: '',
    supabaseUrl: '',
  }),
}));

vi.mock('@/utils/checkout', async () => {
  const actual = await vi.importActual<typeof import('@/utils/checkout')>('@/utils/checkout');

  return {
    ...actual,
    redirectToCheckout: vi.fn(),
  };
});

import { CartCheckoutPanel } from '@/components/cart/cart-checkout-panel';
import { useCartStore } from '@/hooks/use-cart';
import { useCheckoutUiStore } from '@/hooks/use-checkout-ui';
import { CHECKOUT_ATTEMPT_STORAGE_KEY, getValidatedCheckoutUrl, redirectToCheckout } from '@/utils/checkout';
import { server } from '../msw/server';
import {
  createCartItem,
  createCheckoutSessionResponse,
} from '../fixtures';
import {
  renderWithProviders,
  resetStores,
} from '../test-utils';

const QUOTE_URL = /\/api\/v1\/checkout\/quote$/;
const SESSION_URL = /\/api\/v1\/checkout\/session$/;
const RELEASE_URL = /\/api\/v1\/checkout\/session\/release$/;

function createGooglePrediction(description: string): GoogleAutocompletePrediction {
  return {
    placePrediction: {
      text: { toString: () => description },
      toPlace: vi.fn(() => ({
        addressComponents: [],
        fetchFields: vi.fn(async () => undefined),
      })),
    },
  };
}

interface GoogleAutocompletePrediction {
  placePrediction: {
    text: { toString: () => string };
    toPlace: ReturnType<typeof vi.fn<() => {
      addressComponents?: GoogleAddressComponent[];
      fetchFields: ReturnType<typeof vi.fn<(request: GooglePlaceDetailsRequest) => Promise<void>>>;
    }>>;
  };
}

interface GoogleAddressComponent {
  longText?: string;
  long_name: string;
  shortText?: string;
  short_name: string;
  types: string[];
}

interface GooglePredictionRequest {
  includedPrimaryTypes?: string[];
  includedRegionCodes?: string[];
  input: string;
  language: 'en-CA';
  locationRestriction?: {
    east: number;
    north: number;
    south: number;
    west: number;
  };
  region: 'ca';
  sessionToken: unknown;
}

interface GooglePlaceDetailsRequest {
  fields: string[];
}

interface MockGooglePlaces {
  AutocompleteSessionToken: ReturnType<typeof vi.fn<() => unknown>>;
  fetchAutocompleteSuggestions: ReturnType<typeof vi.fn<(request: GooglePredictionRequest) => Promise<{
    suggestions: GoogleAutocompletePrediction[];
  }>>>;
  fetchFields: ReturnType<typeof vi.fn<(request: GooglePlaceDetailsRequest) => Promise<void>>>;
  importLibrary: ReturnType<typeof vi.fn<(libraryName: 'places') => Promise<unknown>>>;
  toPlace: ReturnType<typeof vi.fn<() => {
    addressComponents?: GoogleAddressComponent[];
    fetchFields: ReturnType<typeof vi.fn<(request: GooglePlaceDetailsRequest) => Promise<void>>>;
  }>>;
}

function installMockGooglePlaces(): MockGooglePlaces {
  const AutocompleteSessionToken = vi.fn(function () {
    return {};
  });
  const fetchFields = vi.fn(async () => undefined);
  const place = {
    addressComponents: [
      { long_name: '123', longText: '123', short_name: '123', shortText: '123', types: ['street_number'] },
      { long_name: 'Maple Street', longText: 'Maple Street', short_name: 'Maple St', shortText: 'Maple St', types: ['route'] },
      { long_name: 'Unit 1204', longText: 'Unit 1204', short_name: '1204', shortText: '1204', types: ['subpremise'] },
      { long_name: 'Vancouver', longText: 'Vancouver', short_name: 'Vancouver', shortText: 'Vancouver', types: ['locality'] },
      { long_name: 'British Columbia', longText: 'British Columbia', short_name: 'BC', shortText: 'BC', types: ['administrative_area_level_1'] },
      { long_name: 'V6B 1A1', longText: 'V6B 1A1', short_name: 'V6B 1A1', shortText: 'V6B 1A1', types: ['postal_code'] },
      { long_name: 'Canada', longText: 'Canada', short_name: 'CA', shortText: 'CA', types: ['country'] },
    ],
    fetchFields,
  };
  const toPlace = vi.fn(() => place);
  const fetchAutocompleteSuggestions = vi.fn(async () => ({
    suggestions: [
      {
        placePrediction: {
          text: { toString: () => '123 Maple Street, Vancouver, BC, Canada' },
          toPlace,
        },
      },
    ],
  }));
  const importLibrary = vi.fn(async (libraryName: 'places') => {
    if (libraryName !== 'places') {
      throw new Error(`Unexpected library ${libraryName}`);
    }

    return {
      AutocompleteSessionToken,
      AutocompleteSuggestion: {
        fetchAutocompleteSuggestions,
      },
    };
  });
  const browserWindow = window as Window & {
    google?: {
      maps?: {
        importLibrary: typeof importLibrary;
        places?: {
          AutocompleteSuggestion: {
            fetchAutocompleteSuggestions: typeof fetchAutocompleteSuggestions;
          };
        };
      };
    };
  };

  browserWindow.google = {
    maps: {
      importLibrary,
      places: {
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions,
        },
      },
    },
  };

  return {
    AutocompleteSessionToken,
    fetchAutocompleteSuggestions,
    fetchFields,
    importLibrary,
    toPlace,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  analyticsMocks.trackAddToCart.mockClear();
  analyticsMocks.trackBeginCheckout.mockClear();
  analyticsMocks.trackRemoveFromCart.mockClear();
  publicEnvMock.googleMapsApiKey = '';
  delete (window as Window & { google?: unknown }).google;
  document
    .querySelectorAll('script[data-popbox-google-places="true"]')
    .forEach((script) => script.remove());
});

function createQuoteResponse(overrides: Partial<{
  appliedFreeShippingThresholdCents: number;
  shippingRegion: 'calgary' | 'alberta' | 'canada';
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  addressProof: string;
  addressValidationStatus: 'verified' | 'unverified';
  expiresAt: string;
}> = {}) {
  const data = {
    subtotalCents: 4999,
    shippingCents: 1200,
    shippingRegion: 'canada',
    appliedFreeShippingThresholdCents: 14900,
    taxCents: 744,
    totalCents: 6943,
    ...overrides,
    taxBreakdown: {
      countryCode: 'CA',
      provinceCode: 'BC',
      taxableAmountCents: 6199,
      gstRatePpm: 50000,
      pstRatePpm: 70000,
      hstRatePpm: 0,
      qstRatePpm: 0,
      gstCents: 310,
      pstCents: 434,
      hstCents: 0,
      qstCents: 0,
      totalTaxCents: overrides.taxCents ?? 744,
    },
  };

  return {
    code: 200,
    data,
    message: 'Checkout quote calculated',
    status: 'success',
    success: true,
  };
}

function createAddressNeedsConfirmationResponse(suggestedAddress: Partial<{
  city: string;
  countryCode: 'CA';
  line1: string;
  line2: string;
  postalCode: string;
  province: string;
}> = {}) {
  return {
    code: 422,
    errors: {
      code: 'ADDRESS_NEEDS_CONFIRMATION',
      message: 'Please confirm the corrected shipping address before checkout.',
      suggestedAddress: {
        line1: '123 Queen St W',
        line2: '',
        city: 'Toronto',
        province: 'ON',
        postalCode: 'M5H 2M9',
        countryCode: 'CA',
        ...suggestedAddress,
      },
    },
    message: 'Please confirm the corrected shipping address before checkout.',
    success: false,
  };
}

function createAddressErrorResponse(code: string) {
  return {
    code: 422,
    errors: {
      code,
      message: 'Raw backend address validation message.',
    },
    message: 'Raw backend address validation message.',
    success: false,
  };
}

async function fillValidCheckoutForm() {
  await userEvent.type(screen.getByLabelText('Email'), 'customer@example.com');
  await userEvent.type(screen.getByLabelText('Phone'), '+1 780 555 0100');
  await userEvent.type(screen.getByLabelText('Full name'), 'Ada Lovelace');
  await userEvent.type(screen.getByLabelText('Street address'), '123 Maple Street');
  await userEvent.type(screen.getByLabelText('City'), 'Vancouver');
  await userEvent.selectOptions(screen.getByLabelText('Province'), 'BC');
  await userEvent.type(screen.getByLabelText('Postal code'), 'V6B 1A1');
}

/** What a reload in the same tab brings back. */
function expectValidCheckoutForm() {
  expect(screen.getByLabelText('Email')).toHaveValue('customer@example.com');
  expect(screen.getByLabelText('Phone')).toHaveValue('(780) 555-0100');
  expect(screen.getByLabelText('Full name')).toHaveValue('Ada Lovelace');
  expect(screen.getByLabelText('Street address')).toHaveValue('123 Maple Street');
  expect(screen.getByLabelText('City')).toHaveValue('Vancouver');
  expect(screen.getByLabelText('Province')).toHaveValue('BC');
  expect(screen.getByLabelText('Postal code')).toHaveValue('V6B 1A1');
}

async function fillTorontoCheckoutForm() {
  await userEvent.type(screen.getByLabelText('Email'), 'customer@example.com');
  await userEvent.type(screen.getByLabelText('Phone'), '+1 780 555 0100');
  await userEvent.type(screen.getByLabelText('Full name'), 'Ada Lovelace');
  await userEvent.type(screen.getByLabelText('Street address'), '123 Queen St. W');
  await userEvent.type(screen.getByLabelText('City'), 'toronto');
  await userEvent.selectOptions(screen.getByLabelText('Province'), 'ON');
  await userEvent.type(screen.getByLabelText('Postal code'), 'm5h2m9');
}

// Each wait may take 3 seconds (tests/setup.ts), so a test with several waits needs more than the default 5.
describe('CartCheckoutPanel', { timeout: 15_000 }, () => {
  it('keeps manual address entry usable when address autocomplete is unavailable', async () => {
    resetStores();

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
      http.post(SESSION_URL, async () => HttpResponse.json(createCheckoutSessionResponse(), { status: 201 })),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByText('$69.43')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));

    await waitFor(() => {
      expect(redirectToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/pay/cs_test_123');
    });
    expect(analyticsMocks.trackBeginCheckout).toHaveBeenCalledOnce();
    expect(analyticsMocks.trackBeginCheckout).toHaveBeenCalledWith(useCartStore.getState().items);
  });

  it('keeps manual address entry usable when the Google Maps script fails', async () => {
    resetStores();
    publicEnvMock.googleMapsApiKey = 'test-public-google-key';

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
      http.post(SESSION_URL, async () => HttpResponse.json(createCheckoutSessionResponse(), { status: 201 })),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await userEvent.type(screen.getByLabelText('Street address'), '123 M');
    await waitFor(() => {
      expect(document.querySelectorAll('script[data-popbox-google-places="true"]')).toHaveLength(1);
    });

    act(() => {
      document
        .querySelector<HTMLScriptElement>('script[data-popbox-google-places="true"]')
        ?.dispatchEvent(new Event('error'));
    });

    await userEvent.clear(screen.getByLabelText('Street address'));
    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByText('$69.43')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));

    await waitFor(() => {
      expect(redirectToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/pay/cs_test_123');
    });
  });

  it('keeps manual address entry usable when Google loads without importLibrary', async () => {
    resetStores();
    publicEnvMock.googleMapsApiKey = 'test-public-google-key';

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await userEvent.type(screen.getByLabelText('Street address'), '123 M');
    await waitFor(() => {
      expect(document.querySelectorAll('script[data-popbox-google-places="true"]')).toHaveLength(1);
    });

    act(() => {
      (window as Window & {
        google?: {
          maps?: {
            __ib__?: () => void;
          };
        };
      }).google?.maps?.__ib__?.();
    });

    await userEvent.clear(screen.getByLabelText('Street address'));
    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByText('$69.43')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
  });

  it('fills checkout address fields from a Canadian Google Places prediction without blocking manual edits', async () => {
    resetStores();
    publicEnvMock.googleMapsApiKey = 'test-public-google-key';
    const googlePlaces = installMockGooglePlaces();
    const quoteBodies: unknown[] = [];

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        quoteBodies.push(await request.json());
        return HttpResponse.json(createQuoteResponse());
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await userEvent.type(screen.getByLabelText('Street address'), '123 Map');

    expect(await screen.findByRole('option', {
      name: '123 Maple Street, Vancouver, BC, Canada',
    })).toBeInTheDocument();
    expect(googlePlaces.importLibrary).toHaveBeenCalledWith('places');
    expect(googlePlaces.fetchAutocompleteSuggestions).toHaveBeenCalledWith(
      expect.objectContaining({
        includedRegionCodes: ['ca'],
        language: 'en-CA',
        region: 'ca',
        sessionToken: expect.anything(),
      }),
    );
    expect(googlePlaces.fetchAutocompleteSuggestions.mock.calls[0]?.[0]).not.toHaveProperty('includedPrimaryTypes');
    expect(googlePlaces.fetchAutocompleteSuggestions.mock.calls[0]?.[0]).not.toHaveProperty('locationRestriction');

    await userEvent.click(screen.getByRole('option', {
      name: '123 Maple Street, Vancouver, BC, Canada',
    }));

    expect(googlePlaces.toPlace).toHaveBeenCalled();
    expect(googlePlaces.fetchFields).toHaveBeenCalledWith({
      fields: ['addressComponents'],
    });
    expect(screen.getByLabelText('Street address')).toHaveValue('123 Maple Street');
    expect(screen.getByLabelText('Apartment, suite, etc. (optional)')).toHaveValue('Unit 1204');
    expect(screen.getByLabelText('City')).toHaveValue('Vancouver');
    expect(screen.getByLabelText('Province')).toHaveValue('BC');
    expect(screen.getByLabelText('Postal code')).toHaveValue('V6B 1A1');
    expect(screen.getByLabelText('Country')).toHaveValue('Canada');
    expect(screen.queryByRole('option', {
      name: '123 Maple Street, Vancouver, BC, Canada',
    })).not.toBeInTheDocument();
    expect(googlePlaces.AutocompleteSessionToken).toHaveBeenCalledTimes(1);

    await userEvent.type(screen.getByLabelText('Email'), 'customer@example.com');
    await userEvent.type(screen.getByLabelText('Phone'), '+1 780 555 0100');
    await userEvent.type(screen.getByLabelText('Full name'), 'Ada Lovelace');

    await waitFor(() => {
      expect(quoteBodies.length).toBeGreaterThan(0);
    });
    expect(JSON.stringify(quoteBodies.at(-1))).not.toContain('addressComponents');
    expect(JSON.stringify(quoteBodies.at(-1))).not.toContain('placePrediction');

    await userEvent.clear(screen.getByLabelText('Street address'));
    await userEvent.type(screen.getByLabelText('Street address'), '125 Maple Street');

    expect(screen.getByLabelText('Street address')).toHaveValue('125 Maple Street');
  });

  it('keeps stale Google autocomplete responses from overwriting newer suggestions', async () => {
    resetStores();
    publicEnvMock.googleMapsApiKey = 'test-public-google-key';
    const googlePlaces = installMockGooglePlaces();
    let resolveFirstRequest: ((response: { suggestions: GoogleAutocompletePrediction[] }) => void) | null = null;
    let resolveSecondRequest: ((response: { suggestions: GoogleAutocompletePrediction[] }) => void) | null = null;

    googlePlaces.fetchAutocompleteSuggestions.mockImplementation((request) => new Promise((resolve) => {
      if (request.input === '123 Map') {
        resolveFirstRequest = resolve;
        return;
      }

      if (request.input === '123 Maple') {
        resolveSecondRequest = resolve;
        return;
      }

      resolve({ suggestions: [] });
    }));

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await userEvent.type(screen.getByLabelText('Street address'), '123 Map');

    await waitFor(() => {
      expect(resolveFirstRequest).not.toBeNull();
    });

    await userEvent.type(screen.getByLabelText('Street address'), 'le');

    await waitFor(() => {
      expect(resolveSecondRequest).not.toBeNull();
    });

    act(() => {
      resolveSecondRequest?.({
        suggestions: [createGooglePrediction('123 Maple Avenue, Toronto, ON, Canada')],
      });
    });

    expect(await screen.findByRole('option', {
      name: '123 Maple Avenue, Toronto, ON, Canada',
    })).toBeInTheDocument();

    act(() => {
      resolveFirstRequest?.({
        suggestions: [createGooglePrediction('123 Map Road, Calgary, AB, Canada')],
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole('option', {
        name: '123 Map Road, Calgary, AB, Canada',
      })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('option', {
      name: '123 Maple Avenue, Toronto, ON, Canada',
    })).toBeInTheDocument();
  });

  it('keeps Google autocomplete visible when typing line 1 after accepting a backend suggestion', async () => {
    resetStores();
    publicEnvMock.googleMapsApiKey = 'test-public-google-key';
    const googlePlaces = installMockGooglePlaces();
    const quoteBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        const body = await request.json() as Record<string, unknown>;

        quoteBodies.push(body);

        if (body.confirmedAddress === true) {
          return HttpResponse.json(createQuoteResponse());
        }

        return HttpResponse.json(createAddressNeedsConfirmationResponse(), { status: 422 });
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    expect(await screen.findByText('Confirm your shipping address')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use suggested address' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });

    googlePlaces.fetchAutocompleteSuggestions.mockClear();

    await userEvent.clear(screen.getByLabelText('Street address'));
    await userEvent.type(screen.getByLabelText('Street address'), '123 Map');

    await waitFor(() => {
      expect(googlePlaces.fetchAutocompleteSuggestions).toHaveBeenCalledWith(
        expect.objectContaining({
          includedRegionCodes: ['ca'],
          input: '123 Map',
        }),
      );
    });
    expect(screen.getByRole('option', {
      name: '123 Maple Street, Vancouver, BC, Canada',
    })).toBeInTheDocument();

    await waitFor(() => {
      expect(quoteBodies.at(-1)).not.toHaveProperty('confirmedAddress');
    });
  });

  it('lazy-loads the Google Maps script once after eligible address entry', async () => {
    resetStores();
    publicEnvMock.googleMapsApiKey = 'test-public-google-key';

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    const firstRender = renderWithProviders(<CartCheckoutPanel />);
    expect(document.querySelectorAll('script[data-popbox-google-places="true"]')).toHaveLength(0);
    await userEvent.type(screen.getByLabelText('Street address'), '123 M');

    await waitFor(() => {
      expect(document.querySelectorAll('script[data-popbox-google-places="true"]')).toHaveLength(1);
    });

    firstRender.unmount();
    renderWithProviders(<CartCheckoutPanel />);
    await userEvent.type(screen.getByLabelText('Street address'), '124 M');

    await waitFor(() => {
      expect(document.querySelectorAll('script[data-popbox-google-places="true"]')).toHaveLength(1);
    });
  });

  it('renders backend quote totals and tax breakdown without calculating totals on the client', async () => {
    resetStores();
    let requestBody: unknown = null;

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        requestBody = await request.json();
        return HttpResponse.json(createQuoteResponse({
          appliedFreeShippingThresholdCents: 14900,
          shippingCents: 1599,
          shippingRegion: 'canada',
          totalCents: 7342,
        }));
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByText('$49.99')).toBeInTheDocument();
      expect(screen.getByText('$15.99')).toBeInTheDocument();
      expect(screen.getByText('$7.44')).toBeInTheDocument();
      expect(screen.getByText('$73.42')).toBeInTheDocument();
      expect(screen.getByText('You’re $99.01 away from free shipping across Canada.')).toBeInTheDocument();
    });
    expect(screen.getByText('GST 5%')).toBeInTheDocument();
    expect(screen.getByText('PST 7%')).toBeInTheDocument();
    expect(screen.queryByText(/Backend quote/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('cart-summary-backend-totals')).toBeInTheDocument();
    expect(requestBody).toMatchObject({
      billingSameAsShipping: true,
      email: 'customer@example.com',
      items: [
        {
          productId: '11111111-1111-4111-8111-111111111111',
          quantity: 1,
        },
      ],
      phone: '+17805550100',
      shippingAddress: {
        city: 'Vancouver',
        countryCode: 'CA',
        fullName: 'Ada Lovelace',
        line1: '123 Maple Street',
        postalCode: 'V6B 1A1',
        province: 'BC',
      },
    });
    expect(requestBody).not.toHaveProperty('firstName');
    expect(requestBody).not.toHaveProperty('lastName');
  });

  it('requires a valid Canadian phone before quoting and formats it on blur', async () => {
    resetStores();
    const quoteBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        quoteBodies.push(await request.json() as Record<string, unknown>);
        return HttpResponse.json(createQuoteResponse());
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    const phoneInput = screen.getByLabelText('Phone');
    expect(phoneInput).toHaveAttribute('type', 'tel');
    expect(phoneInput).toHaveAttribute('autocomplete', 'tel');
    expect(phoneInput).toHaveAttribute('aria-required', 'true');
    expect(screen.queryByLabelText('Phone (optional)')).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Email'), 'customer@example.com');
    await userEvent.click(phoneInput);
    await userEvent.tab();
    expect(await screen.findByText('Phone number is required.')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Full name'), 'Ada Lovelace');
    await userEvent.type(screen.getByLabelText('Street address'), '123 Maple Street');
    await userEvent.type(screen.getByLabelText('City'), 'Vancouver');
    await userEvent.selectOptions(screen.getByLabelText('Province'), 'BC');
    await userEvent.type(screen.getByLabelText('Postal code'), 'V6B 1A1');

    await userEvent.type(phoneInput, '212 555 0100');
    await userEvent.tab();
    expect(await screen.findByText('Enter a valid Canadian phone number.')).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(quoteBodies).toHaveLength(0);

    // The button stays pressable: it points at what's wrong instead of silently refusing.
    await userEvent.click(screen.getByTestId('cart-checkout-submit'));
    expect(phoneInput).toHaveFocus();
    expect(screen.getByTestId('cart-checkout-incomplete')).toHaveTextContent('Complete: Phone.');
    expect(phoneInput).toHaveAttribute('aria-describedby', 'checkout-phone-error');
    expect(quoteBodies).toHaveLength(0);

    await userEvent.clear(phoneInput);
    await userEvent.type(phoneInput, '604.555.0100');
    expect(screen.queryByText('Enter a valid Canadian phone number.')).not.toBeInTheDocument();
    await userEvent.tab();
    expect(phoneInput).toHaveValue('(604) 555-0100');

    await waitFor(() => {
      expect(quoteBodies.at(-1)).toMatchObject({ phone: '+16045550100' });
    });
    expect(new Set(quoteBodies.map((body) => body.phone))).toEqual(new Set(['+16045550100']));
  });

  it('lists every missing field and focuses the first one when Check Out is pressed on an empty form', async () => {
    resetStores();
    act(() => {
      useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] });
    });

    renderWithProviders(<CartCheckoutPanel />);

    const submit = screen.getByTestId('cart-checkout-submit');
    expect(submit).toBeEnabled();
    expect(screen.getByTestId('cart-checkout-incomplete')).toBeEmptyDOMElement();

    await userEvent.click(submit);

    expect(screen.getByLabelText('Email')).toHaveFocus();
    expect(screen.getByTestId('cart-checkout-incomplete')).toHaveTextContent(
      'Complete: Email, Phone, Full name, Street address, City, Province, Postal code.',
    );
    expect(submit).toHaveAttribute('aria-describedby', 'cart-checkout-incomplete');
    for (const label of ['Email', 'Full name', 'Street address', 'City', 'Province', 'Postal code']) {
      expect(screen.getByLabelText(label)).toHaveAttribute('aria-required', 'true');
    }

    await userEvent.type(screen.getByLabelText('Email'), 'customer@example.com');
    expect(screen.getByTestId('cart-checkout-incomplete')).not.toHaveTextContent('Email');
  });

  it('shows one full name field and places the only checkout button below the order summary', () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    expect(screen.getAllByLabelText('Full name')).toHaveLength(1);
    expect(screen.queryByLabelText(/First name/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Last name/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Backend quote/i)).not.toBeInTheDocument();

    const buttons = screen.getAllByRole('button', { name: 'Check Out' });
    expect(buttons).toHaveLength(1);
    expect(screen.getByTestId('cart-checkout-submit')).toBe(buttons[0]);

    const summaryColumn = screen.getByTestId('cart-summary-column');

    expect(within(summaryColumn).getByTestId('cart-summary')).toBeInTheDocument();
    expect(within(summaryColumn).getByTestId('cart-checkout-submit')).toBeInTheDocument();
  });

  it('renders an optional order note field with a live 200 character counter', async () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    const noteField = screen.getByLabelText('Order Note (optional)');

    expect(noteField).toHaveAttribute('placeholder', 'Anything we should know about your order?');
    expect(noteField).toHaveAttribute('maxLength', '200');
    expect(screen.getByText('0 / 200')).toBeInTheDocument();

    await userEvent.type(noteField, 'Please pack carefully.');

    expect(screen.getByText('22 / 200')).toBeInTheDocument();
  });

  it('limits pasted order notes to 200 characters', async () => {
    resetStores();

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    const noteField = screen.getByLabelText('Order Note (optional)');

    const user = userEvent.setup();
    await user.click(noteField);
    await user.paste('a'.repeat(205));

    expect(noteField).toHaveValue('a'.repeat(200));
    expect(screen.getByText('200 / 200')).toBeInTheDocument();
  });

  it('does not send order notes with checkout quotes or refetch quotes when notes change', async () => {
    resetStores();
    const quoteBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        quoteBodies.push(await request.json() as Record<string, unknown>);
        return HttpResponse.json(createQuoteResponse());
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByText('$69.43')).toBeInTheDocument();
    });

    const quoteCountAfterFreshQuote = quoteBodies.length;
    expect(quoteBodies.at(-1)).not.toHaveProperty('customerNote');

    await userEvent.type(screen.getByLabelText('Order Note (optional)'), '  Please pack away from heavy items.  ');

    expect(quoteBodies).toHaveLength(quoteCountAfterFreshQuote);
    expect(screen.getByText('$69.43')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
  });

  it('keeps the order summary out of recalculating state when only the order note changes', async () => {
    resetStores();
    const quoteBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        quoteBodies.push(await request.json() as Record<string, unknown>);
        return HttpResponse.json(createQuoteResponse());
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });

    const quoteCountAfterFreshQuote = quoteBodies.length;

    await userEvent.type(screen.getByLabelText('Order Note (optional)'), 'Leave near the lobby.');

    expect(quoteBodies).toHaveLength(quoteCountAfterFreshQuote);
    expect(screen.getByText('$69.43')).toBeInTheDocument();
    expect(screen.queryByText('$61.99')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
  });

  it('shows quote validation errors and keeps checkout disabled', async () => {
    resetStores();

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json({
        code: 400,
        errors: {
          errors: ['Shipping countryCode must be CA'],
        },
        message: 'Invalid request body - checkout quote request',
        success: false,
      }, { status: 400 })),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'We couldn’t estimate tax for this address. Review your shipping details and try again.',
      );
    });
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeDisabled();
    expect(analyticsMocks.trackBeginCheckout).not.toHaveBeenCalled();
  });

  it('says the details look fine when the quote service fails, with Try again beside the error', async () => {
    resetStores();
    let quoteCalls = 0;

    server.use(
      http.post(QUOTE_URL, async () => {
        quoteCalls += 1;
        return quoteCalls === 1
          ? HttpResponse.json({ code: 503, message: 'Unavailable', success: false }, { status: 503 })
          : HttpResponse.json(createQuoteResponse());
      }),
    );

    act(() => {
      useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] });
    });

    renderWithProviders(<CartCheckoutPanel />);
    await fillValidCheckoutForm();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We couldn’t calculate your total');
    expect(alert).toHaveTextContent('Your details look fine, so please try again.');
    expect(screen.queryByRole('button', { name: 'Refresh quote' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(quoteCalls).toBe(2);
  });

  it('marks the field the backend blamed with its own message', async () => {
    resetStores();

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json({
        code: 400,
        errors: {
          code: 'ADDRESS_INVALID',
          message: 'The postal code must match the shipping province or territory.',
          fieldErrors: { postalCode: 'ADDRESS_INVALID' },
        },
        message: 'The postal code must match the shipping province or territory.',
        success: false,
      }, { status: 400 })),
    );

    act(() => {
      useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] });
    });

    renderWithProviders(<CartCheckoutPanel />);
    await fillValidCheckoutForm();

    await waitFor(() => expect(screen.getByLabelText('Postal code')).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getAllByText('The postal code must match the shipping province or territory.').length)
      .toBeGreaterThan(0);
  });

  it('checks postal code format and province on blur, formats it, and fills an empty province', async () => {
    resetStores();
    act(() => {
      useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] });
    });

    renderWithProviders(<CartCheckoutPanel />);

    const postal = screen.getByLabelText('Postal code');
    expect(postal).toHaveAttribute('autocapitalize', 'characters');
    expect(screen.getByLabelText('Province')).toHaveAttribute('autocomplete', 'address-level1');

    await userEvent.type(postal, '12345');
    await userEvent.tab();
    expect(await screen.findByText('Enter a valid Canadian postal code, like T2P 1J9.')).toBeInTheDocument();

    await userEvent.clear(postal);
    await userEvent.type(postal, 't2p1j9');
    await userEvent.tab();
    expect(postal).toHaveValue('T2P 1J9');
    expect(screen.getByLabelText('Province')).toHaveValue('AB');

    await userEvent.selectOptions(screen.getByLabelText('Province'), 'BC');
    expect(
      await screen.findByText('This postal code is in a different province. Check the postal code or province.'),
    ).toBeInTheDocument();
  });

  it('shows address and tax copy for an ADDRESS_INVALID quote 400, never payment-link copy', async () => {
    resetStores();

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(
        createAddressErrorResponse('ADDRESS_INVALID'),
        { status: 400 },
      )),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    const alert = await screen.findByRole('alert');

    expect(alert).toHaveTextContent(
      'We could not validate this shipping address or product. Please check the street address, city, province and postal code, or the product availability.',
    );
    expect(alert).not.toHaveTextContent('payment link');
  });

  it('uses the confirmed canonical address while displaying backend-provided regional context', async () => {
    resetStores();
    const quoteBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        const body = await request.json() as Record<string, unknown>;

        quoteBodies.push(body);

        if (body.confirmedAddress === true) {
          return HttpResponse.json(createQuoteResponse({
            appliedFreeShippingThresholdCents: 7700,
            shippingRegion: 'calgary',
          }));
        }

        return HttpResponse.json(createAddressNeedsConfirmationResponse(), { status: 422 });
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    expect(await screen.findByText('Confirm your shipping address')).toBeInTheDocument();
    expect(screen.getByText('123 Queen St W')).toBeInTheDocument();
    expect(screen.getByText('Toronto, ON M5H 2M9')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Use suggested address' }));

    await waitFor(() => {
      expect(quoteBodies.some((body) => body.confirmedAddress === true)).toBe(true);
      expect(screen.getByText('You’re $27.01 away from free shipping in Calgary.')).toBeInTheDocument();
    });

    const confirmedBody = quoteBodies.find((body) => body.confirmedAddress === true);

    expect(confirmedBody).toMatchObject({
      confirmedAddress: true,
      phone: '+17805550100',
      shippingAddress: {
        city: 'Toronto',
        countryCode: 'CA',
        fullName: 'Ada Lovelace',
        line1: '123 Queen St W',
        line2: null,
        postalCode: 'M5H 2M9',
        province: 'ON',
      },
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });
  });

  it('does not show the same accepted suggested address again', async () => {
    resetStores();
    const quoteBodies: Array<Record<string, unknown>> = [];
    let repeatedAcceptedSuggestion = true;

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        const body = await request.json() as Record<string, unknown>;

        quoteBodies.push(body);

        if (body.confirmedAddress === true) {
          return HttpResponse.json(createQuoteResponse());
        }

        if (quoteBodies.length > 1 && repeatedAcceptedSuggestion) {
          repeatedAcceptedSuggestion = false;
          return HttpResponse.json(createAddressNeedsConfirmationResponse(), { status: 422 });
        }

        return HttpResponse.json(createAddressNeedsConfirmationResponse(), { status: 422 });
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    expect(await screen.findByText('Confirm your shipping address')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Use suggested address' }));

    await waitFor(() => {
      expect(quoteBodies.some((body) => body.confirmedAddress === true)).toBe(true);
    });

    expect(screen.queryByText('Confirm your shipping address')).not.toBeInTheDocument();
  });

  it('skips address confirmation when the backend suggested address matches after normalization', async () => {
    resetStores();
    const quoteBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        const body = await request.json() as Record<string, unknown>;

        quoteBodies.push(body);

        if (body.confirmedAddress === true) {
          return HttpResponse.json(createQuoteResponse());
        }

        return HttpResponse.json(createAddressNeedsConfirmationResponse({
          city: 'Toronto',
          line1: '123 Queen St W',
          postalCode: 'M5H 2M9',
          province: 'ON',
        }), { status: 422 });
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillTorontoCheckoutForm();

    await waitFor(() => {
      expect(quoteBodies.some((body) => body.confirmedAddress === true)).toBe(true);
    });
    expect(screen.queryByText('Confirm your shipping address')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Street address')).toHaveValue('123 Queen St. W');
    expect(screen.getByLabelText('Postal code')).toHaveValue('m5h2m9');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });
  });

  it('clears address confirmation when the user edits the address manually', async () => {
    resetStores();
    const quoteBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        const body = await request.json() as Record<string, unknown>;

        quoteBodies.push(body);

        if (quoteBodies.length === 1) {
          return HttpResponse.json(createAddressNeedsConfirmationResponse(), { status: 422 });
        }

        return HttpResponse.json(createQuoteResponse());
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    expect(await screen.findByText('Confirm your shipping address')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Edit address' }));
    expect(screen.queryByText('Confirm your shipping address')).not.toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText('Street address'));
    await userEvent.type(screen.getByLabelText('Street address'), '125 Maple Street');

    await waitFor(() => {
      expect(quoteBodies.length).toBeGreaterThan(1);
    });
    expect(quoteBodies.at(-1)).not.toHaveProperty('confirmedAddress');
  });

  it('shows a new backend suggested address after accepting a different suggestion', async () => {
    resetStores();
    const quoteBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        const body = await request.json() as Record<string, unknown>;

        quoteBodies.push(body);

        if (body.confirmedAddress === true) {
          return HttpResponse.json(createAddressNeedsConfirmationResponse({
            city: 'Ottawa',
            line1: '99 Bank St',
            postalCode: 'K1P 6B9',
            province: 'ON',
          }), { status: 422 });
        }

        return HttpResponse.json(createAddressNeedsConfirmationResponse(), { status: 422 });
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    expect(await screen.findByText('Confirm your shipping address')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use suggested address' }));

    expect(await screen.findByText('99 Bank St')).toBeInTheDocument();
    expect(screen.getByText('Ottawa, ON K1P 6B9')).toBeInTheDocument();
    expect(quoteBodies.some((body) => body.confirmedAddress === true)).toBe(true);
  });

  it('clears the accepted suggested address marker when the user edits apartment or suite', async () => {
    resetStores();
    const quoteBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        const body = await request.json() as Record<string, unknown>;

        quoteBodies.push(body);

        if (body.confirmedAddress === true) {
          return HttpResponse.json(createQuoteResponse());
        }

        return HttpResponse.json(createAddressNeedsConfirmationResponse(), { status: 422 });
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    expect(await screen.findByText('Confirm your shipping address')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use suggested address' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });

    await userEvent.type(screen.getByLabelText('Apartment, suite, etc. (optional)'), 'Unit 4');

    expect(await screen.findByText('Confirm your shipping address')).toBeInTheDocument();
    expect(quoteBodies.at(-1)).not.toHaveProperty('confirmedAddress');
  });

  it('does not redirect to Stripe when session requires address confirmation until the suggestion is accepted', async () => {
    resetStores();
    const sessionBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
      http.post(SESSION_URL, async ({ request }) => {
        const body = await request.json() as Record<string, unknown>;

        sessionBodies.push(body);

        if (body.confirmedAddress === true) {
          return HttpResponse.json(createCheckoutSessionResponse(), { status: 201 });
        }

        return HttpResponse.json(createAddressNeedsConfirmationResponse(), { status: 422 });
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });

    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));

    expect(await screen.findByText('Confirm your shipping address')).toBeInTheDocument();
    expect(redirectToCheckout).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Use suggested address' }));

    await waitFor(() => {
      expect(redirectToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/pay/cs_test_123');
    });
    expect(sessionBodies.at(-1)).toMatchObject({
      confirmedAddress: true,
      phone: '+17805550100',
      shippingAddress: {
        city: 'Toronto',
        countryCode: 'CA',
        fullName: 'Ada Lovelace',
        line1: '123 Queen St W',
        postalCode: 'M5H 2M9',
        province: 'ON',
      },
    });
  });

  it.each([
    [
      'ADDRESS_INVALID',
      'We could not validate this shipping address or product. Please check the street address, city, province and postal code, or the product availability.',
    ],
    [
      'ADDRESS_COUNTRY_UNSUPPORTED',
      'PopBox Studio currently only ships within Canada.',
    ],
    [
      'ADDRESS_VALIDATION_UNAVAILABLE',
      'Address validation is temporarily unavailable. Please try again.',
    ],
    [
      'ADDRESS_CONFIGURATION_ERROR',
      'Checkout is temporarily unavailable. Please try again later.',
    ],
  ])('shows friendly quote copy for %s', async (code, message) => {
    resetStores();

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createAddressErrorResponse(code), { status: 422 })),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(message);
    });
  });

  it('invalidates a successful quote when the cart changes', async () => {
    resetStores();
    let quoteCount = 0;

    server.use(
      http.post(QUOTE_URL, async () => {
        quoteCount += 1;
        return HttpResponse.json(createQuoteResponse({
          subtotalCents: quoteCount === 1 ? 4999 : 9998,
          totalCents: quoteCount === 1 ? 6943 : 12542,
        }));
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });

    act(() => {
      useCartStore.getState().updateQuantity('cart-item-1', 2);
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeDisabled();
    });
    await waitFor(() => {
      expect(screen.getByText('$125.42')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
  });

  it('ignores a stale quote response that arrives after the current cart quote', async () => {
    resetStores();
    let quoteCount = 0;
    let firstQuoteReturned = false;
    let resolveFirstQuote: (() => void) | null = null;

    server.use(
      http.post(QUOTE_URL, async () => {
        quoteCount += 1;

        if (quoteCount === 1) {
          await new Promise<void>((resolve) => {
            resolveFirstQuote = resolve;
          });

          firstQuoteReturned = true;
          return HttpResponse.json(createQuoteResponse({
            appliedFreeShippingThresholdCents: 7700,
            shippingRegion: 'calgary',
          }));
        }

        return HttpResponse.json(createQuoteResponse({
          appliedFreeShippingThresholdCents: 14900,
          shippingRegion: 'canada',
          subtotalCents: 9998,
          totalCents: 12542,
        }));
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(quoteCount).toBe(1);
    });

    act(() => {
      useCartStore.getState().updateQuantity('cart-item-1', 2);
    });

    await waitFor(() => {
      expect(screen.getByText('$125.42')).toBeInTheDocument();
      expect(screen.getByText('You’re $49.02 away from free shipping across Canada.')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();

    act(() => {
      resolveFirstQuote?.();
    });

    await waitFor(() => {
      expect(firstQuoteReturned).toBe(true);
    });
    expect(screen.getByText('$125.42')).toBeInTheDocument();
    expect(screen.getByText('You’re $49.02 away from free shipping across Canada.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
  });

  it('creates checkout with only cart, contact, and shipping payload after a fresh quote', async () => {
    resetStores();
    let sessionBody: Record<string, unknown> | null = null;
    let idempotencyKey: string | null = null;

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
      http.post(SESSION_URL, async ({ request }) => {
        sessionBody = await request.json() as Record<string, unknown>;
        idempotencyKey = request.headers.get('Idempotency-Key');
        return HttpResponse.json(createCheckoutSessionResponse(), { status: 201 });
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });

    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));

    await waitFor(() => {
      expect(redirectToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/pay/cs_test_123');
    });
    expect(idempotencyKey).toMatch(/^checkout-/);
    expect(sessionBody).toMatchObject({
      billingSameAsShipping: true,
      customerNote: null,
      email: 'customer@example.com',
      items: [
        {
          productId: '11111111-1111-4111-8111-111111111111',
          quantity: 1,
        },
      ],
      shippingAddress: {
        countryCode: 'CA',
        province: 'BC',
      },
    });
    expect(sessionBody).not.toHaveProperty('firstName');
    expect(sessionBody).not.toHaveProperty('lastName');
    expect(sessionBody).not.toHaveProperty('subtotalCents');
    expect(sessionBody).not.toHaveProperty('shippingCents');
    expect(sessionBody).not.toHaveProperty('shippingRegion');
    expect(sessionBody).not.toHaveProperty('appliedFreeShippingThresholdCents');
    expect(sessionBody).not.toHaveProperty('taxCents');
    expect(sessionBody).not.toHaveProperty('totalCents');
    expect(sessionBody).not.toHaveProperty('taxBreakdown');
    expect(sessionBody).not.toHaveProperty('contact');
    expect(sessionBody).not.toHaveProperty('visitSource');
  });

  it('sends where the shopper came from with the order, but not with the quote', async () => {
    window.localStorage.setItem('popbox_analytics_consent', 'accepted');
    window.localStorage.setItem('popbox_visit_source', JSON.stringify({ savedAt: Date.now(), value: { source: 'tiktok' } }));
    let quoteBody: Record<string, unknown> | null = null;
    let sessionBody: Record<string, unknown> | null = null;

    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        quoteBody = await request.json() as Record<string, unknown>;
        return HttpResponse.json(createQuoteResponse());
      }),
      http.post(SESSION_URL, async ({ request }) => {
        sessionBody = await request.json() as Record<string, unknown>;
        return HttpResponse.json(createCheckoutSessionResponse(), { status: 201 });
      }),
    );
    act(() => {
      useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] });
    });

    try {
      renderWithProviders(<CartCheckoutPanel />);
      await fillValidCheckoutForm();
      await waitFor(() => expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled());
      await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));

      await waitFor(() => expect(sessionBody).toMatchObject({ visitSource: { source: 'tiktok' } }));
      expect(quoteBody).not.toHaveProperty('visitSource');
    } finally {
      window.localStorage.removeItem('popbox_analytics_consent');
      window.localStorage.removeItem('popbox_visit_source');
    }
  });

  it('clears and suppresses a quote error when checkout session creation succeeds', async () => {
    resetStores();
    let quoteCount = 0;
    let completeSession: (() => void) | null = null;

    server.use(
      http.post(QUOTE_URL, async () => {
        quoteCount += 1;

        if (quoteCount === 1) {
          return HttpResponse.json(createQuoteResponse());
        }

        return HttpResponse.json(createAddressErrorResponse('ADDRESS_INVALID'), { status: 400 });
      }),
      http.post(SESSION_URL, async () => new Promise((resolve) => {
        completeSession = () => {
          resolve(HttpResponse.json(createCheckoutSessionResponse(), { status: 201 }));
        };
      })),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);
    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));

    act(() => {
      const currentItem = useCartStore.getState().items[0];

      useCartStore.setState({
        items: currentItem ? [{ ...currentItem, quantity: 2 }] : [],
      });
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We could not validate this shipping address or product.',
    );

    await act(async () => {
      completeSession?.();
    });

    await waitFor(() => {
      expect(redirectToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/pay/cs_test_123');
    });
    expect(screen.queryByText(/We could not validate this shipping address or product/)).not.toBeInTheDocument();
  });

  it.each([
    ['a missing URL', undefined],
    ['an invalid URL', 'https://example.com/not-stripe'],
  ])('shows payment-link copy only when a successful session response contains %s', async (_label, checkoutUrl) => {
    resetStores();
    vi.mocked(redirectToCheckout).mockImplementationOnce((url) => {
      getValidatedCheckoutUrl(url);
    });

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
      http.post(SESSION_URL, async () => {
        const response = createCheckoutSessionResponse();

        return HttpResponse.json({
          ...response,
          data: {
            ...response.data,
            checkoutUrl,
          },
        }, { status: 201 });
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);
    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We couldn’t start checkout because the payment link was invalid. Please try again.',
    );
  });

  it('sends a trimmed order note with checkout session requests', async () => {
    resetStores();
    const sessionBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
      http.post(SESSION_URL, async ({ request }) => {
        sessionBodies.push(await request.json() as Record<string, unknown>);
        return HttpResponse.json(createCheckoutSessionResponse(), { status: 201 });
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await userEvent.type(screen.getByLabelText('Order Note (optional)'), '  Ring the doorbell once.  ');
    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });

    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));

    await waitFor(() => {
      expect(redirectToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/pay/cs_test_123');
    });
    expect(sessionBodies.at(-1)?.customerNote).toBe('Ring the doorbell once.');
  });

  it('sends a whitespace-only order note as null without blocking checkout', async () => {
    resetStores();
    const sessionBodies: Array<Record<string, unknown>> = [];

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
      http.post(SESSION_URL, async ({ request }) => {
        sessionBodies.push(await request.json() as Record<string, unknown>);
        return HttpResponse.json(createCheckoutSessionResponse(), { status: 201 });
      }),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    renderWithProviders(<CartCheckoutPanel />);

    await userEvent.type(screen.getByLabelText('Order Note (optional)'), '     ');
    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });

    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));

    await waitFor(() => {
      expect(redirectToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/pay/cs_test_123');
    });
    expect(sessionBodies.at(-1)?.customerNote).toBeNull();
  });

  it('blocks the page while checkout session creation is pending and clears the lock after failure', async () => {
    resetStores();
    let failSession: (() => void) | null = null;

    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
      http.post(SESSION_URL, async () => new Promise((resolve) => {
        failSession = () => {
          resolve(HttpResponse.json({
            code: 400,
            message: 'Checkout validation failed.',
            success: false,
          }, { status: 400 }));
        };
      })),
    );

    act(() => {
      useCartStore.setState({
        hasHydrated: true,
        invalidItems: [],
        items: [createCartItem()],
      });
    });

    const { unmount } = renderWithProviders(<CartCheckoutPanel />);

    await fillValidCheckoutForm();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled();
    });

    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));

    const overlay = await screen.findByRole('status', { name: /Preparing secure checkout/i });

    expect(overlay).toHaveTextContent('Your cart is reserved until we hand you off to the secure checkout page.');
    expect(overlay.parentElement).toBe(document.body);
    expect(overlay).toHaveClass('fixed', 'inset-0', 'z-[2147483647]', 'pointer-events-auto');
    expect(screen.getByRole('button', { name: 'Processing...' })).toBeDisabled();
    expect(document.documentElement).toHaveStyle({ overflow: 'hidden' });
    expect(document.body).toHaveStyle({ overflow: 'hidden' });

    await act(async () => {
      failSession?.();
    });

    await waitFor(() => {
      expect(screen.queryByRole('status', { name: /Preparing secure checkout/i })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Checkout validation failed.');
    expect(document.documentElement).not.toHaveStyle({ overflow: 'hidden' });
    expect(document.body).not.toHaveStyle({ overflow: 'hidden' });

    unmount();

    expect(document.documentElement).not.toHaveStyle({ overflow: 'hidden' });
    expect(document.body).not.toHaveStyle({ overflow: 'hidden' });
  });

  it.each([
    { status: 502, errorCode: 'CHECKOUT_CREATION_UNCERTAIN', keepKey: true },
    { status: 409, errorCode: 'CHECKOUT_CREATION_PENDING', keepKey: true },
    { status: 502, errorCode: 'CHECKOUT_RESUME_UNAVAILABLE', keepKey: true },
    { status: 504, errorCode: undefined, keepKey: true },
    { status: 0, errorCode: undefined, keepKey: true, storageBlocked: true },
    { status: 400, errorCode: undefined, keepKey: true },
    { status: 502, errorCode: 'CHECKOUT_CREATION_FAILED', keepKey: false },
  ])('uses the expected checkout key after $status / $errorCode', async ({ status, errorCode, keepKey, storageBlocked }) => {
    if (storageBlocked) {
      vi.stubGlobal('crypto', webcrypto);
      vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
        throw new DOMException('Browser storage is unavailable.', 'SecurityError');
      });
    }

    const keys: (string | null)[] = [];
    const requestBodies: unknown[] = [];
    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
      http.post(SESSION_URL, async ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'));
        requestBodies.push(await request.json());

        if (keys.length === 1) {
          if (status === 0) return HttpResponse.error();
          if (!errorCode) return new HttpResponse('Gateway Timeout', { status });

          return HttpResponse.json({
            code: status,
            success: false,
            message: 'Checkout status is still uncertain. Retry shortly.',
            errors: { code: errorCode, retryable: keepKey },
          }, { status });
        }

        return HttpResponse.json(createCheckoutSessionResponse(), { status: 201 });
      }),
    );

    act(() => {
      useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] });
    });

    renderWithProviders(<CartCheckoutPanel />);
    await fillValidCheckoutForm();
    const checkoutButton = screen.getByRole('button', { name: 'Check Out' });
    await waitFor(() => expect(checkoutButton).toBeEnabled());
    await userEvent.click(checkoutButton);
    await waitFor(() => expect(keys).toHaveLength(1));

    const alert = await screen.findByRole('alert');
    if (errorCode && keepKey) {
      expect(alert).toHaveTextContent('Checkout is still being verified.');
    }

    await waitFor(() => expect(checkoutButton).toBeEnabled());
    await userEvent.click(checkoutButton);
    await waitFor(() => expect(redirectToCheckout).toHaveBeenCalledTimes(1));

    expect(requestBodies).toHaveLength(2);
    expect(requestBodies[1]).toEqual(requestBodies[0]);
    expect(keys[0]).toMatch(/^checkout-/);
    expect(keys[1]).toMatch(/^checkout-/);
    if (keepKey) {
      expect(keys[1]).toBe(keys[0]);
    } else {
      expect(keys[1]).not.toBe(keys[0]);
    }
  });

  it.each([
    { scenario: 'the same request', changeAddress: false, definiteFailure: false },
    { scenario: 'a changed request', changeAddress: true, definiteFailure: false },
    { scenario: 'definitive checkout failure', changeAddress: false, definiteFailure: true },
  ])('uses the expected checkout key after remount for $scenario', async ({ changeAddress, definiteFailure }) => {
    vi.stubGlobal('crypto', webcrypto);
    const requests: { body: unknown; key: string | null }[] = [];
    const releasedKeys: (string | null)[] = [];
    server.use(
      http.post(RELEASE_URL, ({ request }) => {
        releasedKeys.push(request.headers.get('Idempotency-Key'));
        return HttpResponse.json({ code: 200, data: null, message: 'Checkout session released', success: true });
      }),
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
      http.post(SESSION_URL, async ({ request }) => {
        requests.push({ body: await request.json(), key: request.headers.get('Idempotency-Key') });
        if (requests.length !== 1) {
          return HttpResponse.json(createCheckoutSessionResponse(), { status: 201 });
        }
        return definiteFailure ? HttpResponse.json({
          code: 502,
          errors: { code: 'CHECKOUT_CREATION_FAILED', retryable: false },
          message: 'Checkout creation failed.',
          success: false,
        }, { status: 502 }) : HttpResponse.error();
      }),
    );

    act(() => {
      useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] });
    });

    const initialCart = renderWithProviders(<CartCheckoutPanel />);
    await fillValidCheckoutForm();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));
    await screen.findByRole('alert');
    const stored = window.sessionStorage.getItem('popbox-checkout-attempt:v1');
    expect(JSON.parse(stored ?? 'null')).toEqual(definiteFailure ? null : {
      key: requests[0].key,
      payloadHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    const savedDraft = window.sessionStorage.getItem('popbox-checkout-draft:v1');
    initialCart.unmount();

    renderWithProviders(<CartCheckoutPanel />);
    expectValidCheckoutForm();
    if (changeAddress) {
      await userEvent.clear(screen.getByLabelText('City'));
      await userEvent.type(screen.getByLabelText('City'), 'Burnaby');
    }
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check Out' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));
    await waitFor(() => expect(redirectToCheckout).toHaveBeenCalledTimes(1));

    expect(requests).toHaveLength(2);
    expect(requests.map(({ key }) => key)).toEqual([expect.stringMatching(/^checkout-/), expect.stringMatching(/^checkout-/)]);
    if (changeAddress || definiteFailure) {
      expect(requests[1].key).not.toBe(requests[0].key);
    } else {
      expect(requests[1].key).toBe(requests[0].key);
      const { checkoutDraftId, ...order } = requests[1].body as Record<string, unknown>;
      expect(order).toEqual(requests[0].body);
      // A retry sent before a fresh quote can identify its draft without changing the order or key.
      if (checkoutDraftId !== undefined) expect(checkoutDraftId).toBe(savedDraft);
    }
    expect(releasedKeys).toEqual(changeAddress ? [requests[0].key] : []);
    // Kept after the redirect, so the shopper can reopen the same Stripe page.
    expect(JSON.parse(window.sessionStorage.getItem('popbox-checkout-attempt:v1') ?? 'null')).toMatchObject({
      key: requests[1].key,
    });
  });

  describe('after the shopper comes back from Stripe', () => {
    const OUT_OF_STOCK_MESSAGE = 'Not enough stock left for Ichiban Figure. Lower the quantity or remove it to continue.';
    const failure = (status: number, code: string, message = 'Backend message') => HttpResponse.json(
      { code: status, errors: { code }, message, success: false },
      { status },
    );

    /** A backend with one unit left, held by the shopper's own checkout until that is released. */
    function mockLastUnit() {
      const backend = { heldBy: null as string | null, quotes: 0, releasedKeys: [] as string[], sessionKeys: [] as string[] };
      const readKey = (request: Request) => request.headers.get('Idempotency-Key') ?? '';
      server.use(
        http.post(QUOTE_URL, () => {
          backend.quotes += 1;
          return backend.heldBy
            ? failure(409, 'PRODUCT_VARIANT_OUT_OF_STOCK', OUT_OF_STOCK_MESSAGE)
            : HttpResponse.json(createQuoteResponse());
        }),
        http.post(SESSION_URL, ({ request }) => {
          const key = readKey(request);
          if (backend.heldBy && backend.heldBy !== key) return failure(409, 'PRODUCT_VARIANT_OUT_OF_STOCK');
          backend.heldBy = key;
          backend.sessionKeys.push(key);
          return HttpResponse.json(createCheckoutSessionResponse(), { status: 201 });
        }),
        http.post(RELEASE_URL, ({ request }) => {
          backend.releasedKeys.push(readKey(request));
          backend.heldBy = null;
          return HttpResponse.json({ code: 200, data: null, message: 'Checkout session released', success: true });
        }),
      );
      return backend;
    }

    function fillForm(city = 'Vancouver') {
      const fields = {
        Email: 'customer@example.com',
        Phone: '+1 780 555 0100',
        'Full name': 'Ada Lovelace',
        'Street address': '123 Maple Street',
        City: city,
        Province: 'BC',
        'Postal code': 'V6B 1A1',
      };
      for (const [label, value] of Object.entries(fields)) {
        fireEvent.change(screen.getByLabelText(label), { target: { value } });
      }
    }

    async function pressCheckOut(redirects: number) {
      const button = screen.getByRole('button', { name: 'Check Out' });
      await waitFor(() => expect(button).toBeEnabled());
      await userEvent.click(button);
      await waitFor(() => expect(redirectToCheckout).toHaveBeenCalledTimes(redirects));
    }

    async function goToStripe() {
      vi.stubGlobal('crypto', webcrypto);
      act(() => useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] }));
      const cartPage = renderWithProviders(<CartCheckoutPanel />);
      fillForm();
      await pressCheckOut(1);
      return cartPage;
    }

    /** Stripe's own back link loads the cart page again, with the details this tab saved. */
    async function goToStripeAndReload(city?: string) {
      const cartPage = await goToStripe();
      cartPage.unmount();
      act(() => useCheckoutUiStore.getState().endCheckout());
      renderWithProviders(<CartCheckoutPanel />);
      expect(screen.getByLabelText('Street address')).toHaveValue('123 Maple Street');
      if (city) fireEvent.change(screen.getByLabelText('City'), { target: { value: city } });
    }

    /** The browser's Back button brings the page back as it was left. */
    async function goToStripeAndRestore() {
      await goToStripe();
      act(() => useCheckoutUiStore.getState().endCheckout());
    }

    it('reopens the same Stripe page, without calling their own items sold out', async () => {
      const backend = mockLastUnit();
      await goToStripeAndReload();
      await waitFor(() => expect(backend.quotes).toBe(2));
      await pressCheckOut(2);

      expect(screen.queryByText(OUT_OF_STOCK_MESSAGE)).not.toBeInTheDocument();
      expect(backend.sessionKeys).toEqual([backend.sessionKeys[0], backend.sessionKeys[0]]);
      expect(backend.releasedKeys).toEqual([]);
    });

    it('frees the old hold when an order note is added to an order that could have been reopened', async () => {
      const backend = mockLastUnit();
      await goToStripeAndReload();
      await waitFor(() => expect(backend.quotes).toBe(2));
      fireEvent.change(screen.getByLabelText('Order Note (optional)'), { target: { value: 'Leave at the door' } });
      await pressCheckOut(2);

      expect(backend.releasedKeys).toEqual([backend.sessionKeys[0]]);
      expect(backend.sessionKeys[1]).not.toBe(backend.sessionKeys[0]);
    });

    it('frees the old hold before quoting a changed address', async () => {
      const backend = mockLastUnit();
      await goToStripeAndReload('Burnaby');
      await pressCheckOut(2);

      expect(backend.quotes).toBe(2);
      expect(backend.releasedKeys).toEqual([backend.sessionKeys[0]]);
      expect(backend.sessionKeys[1]).not.toBe(backend.sessionKeys[0]);
    });

    it('reopens the same Stripe page from a restored page, without pricing the unchanged cart against its own hold', async () => {
      const backend = mockLastUnit();
      await goToStripeAndRestore();
      await pressCheckOut(2);

      expect(screen.queryByText(OUT_OF_STOCK_MESSAGE)).not.toBeInTheDocument();
      expect(backend.quotes).toBe(1);
      expect(backend.sessionKeys).toEqual([backend.sessionKeys[0], backend.sessionKeys[0]]);
      expect(backend.releasedKeys).toEqual([]);
    });

    it('can retry the last unit when the answer to the first checkout request got lost', async () => {
      const backend = mockLastUnit();
      server.use(http.post(SESSION_URL, ({ request }) => {
        // The backend held the stock, but its answer never reached the shopper.
        backend.heldBy = request.headers.get('Idempotency-Key');
        return HttpResponse.error();
      }, { once: true }));
      act(() => useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] }));
      renderWithProviders(<CartCheckoutPanel />);
      fillForm();
      const button = screen.getByRole('button', { name: 'Check Out' });
      await waitFor(() => expect(button).toBeEnabled());
      await userEvent.click(button);

      expect(await screen.findByRole('alert')).not.toHaveTextContent(OUT_OF_STOCK_MESSAGE);
      const heldKey = backend.heldBy;
      await pressCheckOut(1);

      expect(screen.queryByText(OUT_OF_STOCK_MESSAGE)).not.toBeInTheDocument();
      expect(backend.sessionKeys).toEqual([heldKey]);
    });

    it('frees the old hold before checking out with a new order note on a restored page', async () => {
      const backend = mockLastUnit();
      await goToStripeAndRestore();
      fireEvent.change(screen.getByLabelText('Order Note (optional)'), { target: { value: 'Leave at the door' } });
      await pressCheckOut(2);

      expect(backend.releasedKeys).toEqual([backend.sessionKeys[0]]);
      expect(backend.sessionKeys[1]).not.toBe(backend.sessionKeys[0]);
    });

    it('quotes a cart that changed on a restored page', async () => {
      const backend = mockLastUnit();
      await goToStripeAndRestore();
      act(() => useCartStore.setState({ items: [createCartItem({ quantity: 2 })] }));
      await waitFor(() => expect(backend.quotes).toBe(2));
      await pressCheckOut(2);

      expect(backend.releasedKeys).toEqual([backend.sessionKeys[0]]);
    });

    it('does not start another payment while the first one is being confirmed', async () => {
      const backend = mockLastUnit();
      server.use(http.post(RELEASE_URL, () => failure(409, 'CHECKOUT_PAYMENT_PENDING')));
      await goToStripeAndReload('Burnaby');

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Payment in progress');
      expect(alert).toHaveTextContent('Your payment is being confirmed.');
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeDisabled();
      expect(backend.quotes).toBe(1);
    });

    it('tells the shopper about an order they already paid before letting them place another', async () => {
      const backend = mockLastUnit();
      server.use(http.post(RELEASE_URL, () => {
        backend.heldBy = null;
        return failure(409, 'CHECKOUT_NOT_PAYABLE');
      }));
      await goToStripeAndReload('Burnaby');

      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent('You already placed an order');
      expect(redirectToCheckout).toHaveBeenCalledTimes(1);

      await userEvent.click(within(dialog).getByRole('button', { name: 'Okay' }));
      await screen.findByRole('button', { name: 'Check Out' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await pressCheckOut(2);
      expect(backend.sessionKeys[1]).not.toBe(backend.sessionKeys[0]);
    });

    it('keeps a new checkout when a slow answer about the old one arrives', async () => {
      const backend = mockLastUnit();
      let answerFirstRelease = () => {};
      const firstRelease = new Promise<void>((resolve) => { answerFirstRelease = resolve; });
      let releases = 0;
      server.use(http.post(RELEASE_URL, async () => {
        releases += 1;
        backend.heldBy = null;
        if (releases === 1) await firstRelease;
        return HttpResponse.json({ code: 200, success: true, message: 'Released', data: null });
      }));
      await goToStripeAndReload('Burnaby');
      await waitFor(() => expect(releases).toBe(1));
      fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Richmond' } });
      await waitFor(() => expect(releases).toBe(2));
      await pressCheckOut(2);
      const saved = window.sessionStorage.getItem(CHECKOUT_ATTEMPT_STORAGE_KEY);
      expect(saved).toContain(backend.sessionKeys[1]);

      await act(async () => {
        answerFirstRelease();
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(window.sessionStorage.getItem(CHECKOUT_ATTEMPT_STORAGE_KEY)).toBe(saved);
    });

    it('names the short item when the old hold could not be released', async () => {
      mockLastUnit();
      server.use(http.post(RELEASE_URL, () => failure(502, 'CHECKOUT_RESUME_UNAVAILABLE')));
      await goToStripeAndReload('Burnaby');

      expect(await screen.findByRole('alert')).toHaveTextContent(OUT_OF_STOCK_MESSAGE);
    });

    it('starts a new checkout after the old one expired', async () => {
      const backend = mockLastUnit();
      await goToStripeAndReload();
      const expiredKey = backend.sessionKeys[0];
      server.use(http.post(SESSION_URL, () => {
        backend.heldBy = null;
        return failure(409, 'CHECKOUT_EXPIRED');
      }, { once: true }));

      const button = screen.getByRole('button', { name: 'Check Out' });
      await waitFor(() => expect(button).toBeEnabled());
      await userEvent.click(button);
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Checkout expired');
      expect(alert).toHaveTextContent('you weren’t charged. Press Check Out again');

      await pressCheckOut(2);
      expect(backend.sessionKeys).toEqual([expiredKey, expect.not.stringContaining(expiredKey)]);
    });
  });

  it('keeps a completed checkout on its original key while payment is finalized', async () => {
    const keys: (string | null)[] = [];
    server.use(
      http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())),
      http.post(SESSION_URL, async ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'));
        const pending = keys.length === 1;
        return HttpResponse.json({
          code: 409,
          success: false,
          message: 'The original checkout can no longer be paid.',
          errors: {
            code: pending ? 'CHECKOUT_PAYMENT_PENDING' : 'CHECKOUT_NOT_PAYABLE',
            retryable: pending,
          },
        }, { status: 409 });
      }),
    );

    act(() => {
      useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] });
    });

    renderWithProviders(<CartCheckoutPanel />);
    await fillValidCheckoutForm();
    const checkoutButton = screen.getByRole('button', { name: 'Check Out' });
    await waitFor(() => expect(checkoutButton).toBeEnabled());
    await userEvent.click(checkoutButton);
    expect(await screen.findByRole('alert')).toHaveTextContent('Your payment is being confirmed.');

    await userEvent.click(checkoutButton);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('We couldn’t resume this checkout.');
    });
    expect(keys[0]).toMatch(/^checkout-/);
    expect(keys).toEqual([keys[0], keys[0]]);
    expect(redirectToCheckout).not.toHaveBeenCalled();
  });

  it('requires explicit outage confirmation and keeps the draft ID after a same-tab remount', async () => {
    resetStores();
    const quoteRequests: Array<Record<string, unknown>> = [];
    const sessionRequests: Array<Record<string, unknown>> = [];
    server.use(
      http.post(QUOTE_URL, async ({ request }) => {
        const data = await request.json() as Record<string, unknown>;
        quoteRequests.push(data);
        if (!data.confirmedAddress) return HttpResponse.json({
          code: 422, message: 'Confirm the shipping address you entered.', success: false, errors: { code: 'ADDRESS_MANUAL_CONFIRMATION_REQUIRED', addressProof: 'manual-proof', failure: 'quota' },
        }, { status: 422 });
        return HttpResponse.json(createQuoteResponse({
          addressProof: 'quote-proof', addressValidationStatus: 'unverified', expiresAt: new Date(Date.now() + 600_000).toISOString(),
        }));
      }),
      http.post(SESSION_URL, async ({ request }) => {
        sessionRequests.push(await request.json() as Record<string, unknown>);
        return HttpResponse.json(createCheckoutSessionResponse(), { status: 201 });
      }),
    );
    act(() => useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] }));
    const mounted = renderWithProviders(<CartCheckoutPanel />);
    await fillValidCheckoutForm();
    expect(await screen.findByRole('button', { name: 'Confirm entered address' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check Out' })).toBeDisabled();
    const draft = quoteRequests.at(-1)?.checkoutDraftId;
    expect(draft).toEqual(expect.any(String));
    mounted.unmount();

    renderWithProviders(<CartCheckoutPanel />);
    expectValidCheckoutForm();
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm entered address' }));
    expect(await screen.findByText('We’ll review this address before shipping.')).toBeInTheDocument();
    expect(quoteRequests.at(-1)).toMatchObject({ checkoutDraftId: draft, addressProof: 'manual-proof', confirmedAddress: true });
    expect(sessionRequests).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Check Out' }));
    await waitFor(() => expect(sessionRequests).toHaveLength(1));
    expect(sessionRequests[0]).toMatchObject({ checkoutDraftId: draft, addressProof: 'quote-proof' });
    expect(sessionRequests[0]).not.toHaveProperty('confirmedAddress');
  });

  it('keeps manual entry available when autocomplete quota is exhausted', async () => {
    resetStores();
    publicEnvMock.googleMapsApiKey = 'test-public-google-key';
    const googlePlaces = installMockGooglePlaces();
    googlePlaces.fetchAutocompleteSuggestions.mockRejectedValue({ code: 'RESOURCE_EXHAUSTED' });
    server.use(http.post(QUOTE_URL, async () => HttpResponse.json(createQuoteResponse())));
    act(() => useCartStore.setState({ hasHydrated: true, invalidItems: [], items: [createCartItem()] }));
    renderWithProviders(<CartCheckoutPanel />);
    await userEvent.type(screen.getByLabelText('Street address'), '123 Maple');
    expect(await screen.findByText('Address suggestions are unavailable. You can enter your address manually.')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Street address'));
    await fillValidCheckoutForm();
    expect(await screen.findByText('$69.43')).toBeInTheDocument();
    expect(googlePlaces.fetchAutocompleteSuggestions).toHaveBeenCalledTimes(1);
  });

});
