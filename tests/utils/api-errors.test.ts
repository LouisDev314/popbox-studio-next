import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import { type IBaseApiResponse } from '@/interfaces/api-response';
import {
  getCheckoutAddressError,
  getCheckoutQuoteErrorMessage,
  getFriendlyErrorMessage,
  getAccountApiErrorCode,
  getApiErrorCode,
  getApiErrorDetails,
  getApiErrorNumber,
} from '@/utils/api-errors';

function createAxiosError(
  data: unknown,
  status = 500,
  message = 'Request failed with status code 500',
): AxiosError<IBaseApiResponse<unknown>> {
  return new AxiosError(message, undefined, undefined, undefined, {
    data: data as IBaseApiResponse<unknown>,
    status,
    statusText: 'Server Error',
    headers: {},
    config: { headers: new AxiosHeaders() },
  });
}

describe('getFriendlyErrorMessage', () => {
  it('prefers a backend message over the fallback', () => {
    const error = createAxiosError({
      code: 400,
      data: null,
      message: 'Please choose a valid shipping province.',
      status: 'error',
      success: false,
    }, 400);

    expect(getFriendlyErrorMessage(error, 'Fallback message.')).toBe('Please choose a valid shipping province.');
  });

  it('falls back instead of exposing raw Axios status messages', () => {
    const error = createAxiosError({
      code: 500,
      data: null,
      message: 'Request failed with status code 500',
      status: 'error',
      success: false,
    });

    expect(getFriendlyErrorMessage(error, 'Please try again later.')).toBe('Please try again later.');
  });

  it('replaces the bare server failure message with the fallback', () => {
    const error = createAxiosError({ code: 500, success: false, message: 'Internal server error' });

    expect(getFriendlyErrorMessage(error, 'The tag could not be saved. Please try again.'))
      .toBe('The tag could not be saved. Please try again.');
  });

  it('does not crash on null or scalar validation entries from the backend', () => {
    const error = createAxiosError({
      code: 400,
      errors: { properties: { email: null, phone: { errors: ['Phone is required.'] }, flag: true, count: 3 } },
      message: '',
      success: false,
    }, 400);

    expect(() => getFriendlyErrorMessage(error, 'Fallback message.')).not.toThrow();
    expect(getFriendlyErrorMessage(error, 'Fallback message.')).toBe('properties.phone.errors[0]: Phone is required.');
  });

  it('falls back when the errors field itself is null', () => {
    const error = createAxiosError({ code: 400, errors: null, message: '', success: false }, 400);

    expect(getFriendlyErrorMessage(error, 'Fallback message.')).toBe('Fallback message.');
  });

  it('maps network errors to a connection message', () => {
    const error = new AxiosError('Network Error');

    expect(getFriendlyErrorMessage(error)).toBe('Network error. Please check your connection.');
  });
});

describe('getApiErrorDetails', () => {
  it.each(['Request failed with status code 503', 'Internal server error', 'Service unavailable', 'Bad gateway', ''])(
    'says the service is down instead of "%s"',
    (message) => {
      const error = createAxiosError({ code: 503, success: false, message }, 503);

      expect(getApiErrorDetails(error).message).toBe('The service is temporarily unavailable. Please try again.');
    },
  );

  it('uses the page’s own message for a refusal without a reason', () => {
    const error = createAxiosError({ code: 413, success: false, message: '' }, 413, 'Request failed with status code 413');

    expect(getApiErrorDetails(error, 'Your message could not be sent.').message).toBe('Your message could not be sent.');
  });

  it('keeps the reason the backend gave', () => {
    const error = createAxiosError({ code: 409, success: false, message: 'This order was already refunded.' }, 409);

    expect(getApiErrorDetails(error).message).toBe('This order was already refunded.');
  });
});

describe('API error codes', () => {
  it('reads and classifies stable backend account codes', () => {
    const error = createAxiosError({
      code: 401,
      data: null,
      errors: { code: 'AUTH_TOKEN_INVALID' },
      message: 'Unauthorized',
      status: 'error',
      success: false,
    }, 401);

    expect(getApiErrorCode(error)).toBe('AUTH_TOKEN_INVALID');
    expect(getAccountApiErrorCode(error)).toBe('AUTH_TOKEN_INVALID');
  });
});

describe('getCheckoutAddressError', () => {
  it('extracts a suggested address from ADDRESS_NEEDS_CONFIRMATION', () => {
    const error = createAxiosError({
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
        },
      },
      message: 'Please confirm the corrected shipping address before checkout.',
      success: false,
    }, 422);

    expect(getCheckoutAddressError(error)).toEqual({
      code: 'ADDRESS_NEEDS_CONFIRMATION',
      message: 'Please confirm the corrected shipping address before checkout.',
      suggestedAddress: {
        line1: '123 Queen St W',
        line2: '',
        city: 'Toronto',
        province: 'ON',
        postalCode: 'M5H 2M9',
        countryCode: 'CA',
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
  ])('maps %s to checkout copy', (code, message) => {
    const error = createAxiosError({
      code: 422,
      errors: {
        code,
        message: 'Raw backend message.',
      },
      message: 'Raw backend message.',
      success: false,
    }, 422);

    expect(getCheckoutAddressError(error)).toEqual({
      code,
      message,
      suggestedAddress: null,
    });
  });

  it('falls back to retry copy when confirmation response is missing a usable suggested address', () => {
    const error = createAxiosError({
      code: 422,
      errors: {
        code: 'ADDRESS_NEEDS_CONFIRMATION',
        message: 'Please confirm the corrected shipping address before checkout.',
        suggestedAddress: {
          line1: '123 Queen St W',
          city: 'Toronto',
          province: 'WA',
          postalCode: 'M5H 2M9',
          countryCode: 'US',
        },
      },
      message: 'Please confirm the corrected shipping address before checkout.',
      success: false,
    }, 422);

    expect(getCheckoutAddressError(error)).toEqual({
      code: 'ADDRESS_VALIDATION_UNAVAILABLE',
      message: 'Address validation is temporarily unavailable. Please try again.',
      suggestedAddress: null,
    });
  });
});

describe('getCheckoutQuoteErrorMessage', () => {
  it('uses quote-specific copy for non-address quote failures', () => {
    const error = createAxiosError({
      code: 400,
      errors: {
        code: 'CHECKOUT_QUOTE_INVALID',
        fieldErrors: {
          properties: {
            shippingAddress: {
              errors: ['Invalid shipping address'],
            },
          },
        },
      },
      message: 'We couldn’t start checkout because the payment link was invalid.',
      success: false,
    }, 400);

    expect(getCheckoutQuoteErrorMessage(error)).toBe(
      'We couldn’t estimate tax for this address. Review your shipping details and try again.',
    );
  });
});

describe('getCheckoutQuoteErrorMessage for items that cannot be bought', () => {
  it.each([
    ['CHECKOUT_ITEM_UNAVAILABLE', 404, 'An item in your cart is no longer available. Remove it to continue.'],
    ['CHECKOUT_ITEM_UNAVAILABLE', 409, 'Not enough stock left for Miku Kuji Ticket. Lower the quantity or remove it to continue.'],
    ['PRODUCT_VARIANT_OUT_OF_STOCK', 409, 'Not enough stock left for Figure — Deluxe. Lower the quantity or remove it to continue.'],
  ])('shows the backend message for %s (%i)', (code, status, message) => {
    expect(getCheckoutQuoteErrorMessage(createAxiosError({ code: status, errors: { code }, message, success: false }, status)))
      .toBe(message);
  });
});

describe('getCheckoutQuoteErrorMessage for unreachable pricing', () => {
  it('says the details look fine on a network or server failure', () => {
    const unreachable = 'We couldn’t reach our pricing service. Your details look fine, so please try again.';

    expect(getCheckoutQuoteErrorMessage(new AxiosError('Network Error'))).toBe(unreachable);
    expect(getCheckoutQuoteErrorMessage(createAxiosError({ success: false }, 502))).toBe(unreachable);
  });

  it('asks the customer to wait, not to fix their address, after too many requests', () => {
    expect(getCheckoutQuoteErrorMessage(createAxiosError({ success: false }, 429))).toBe(
      'Too many requests. Your details look fine, so please wait a few minutes and try again.',
    );
  });
});

describe('getCheckoutAddressError field errors', () => {
  it('keeps the backend message and blamed field for ADDRESS_INVALID', () => {
    const error = createAxiosError({
      code: 400,
      errors: {
        code: 'ADDRESS_INVALID',
        message: 'Enter a valid Canadian postal code.',
        fieldErrors: { postalCode: 'ADDRESS_INVALID' },
      },
      message: 'Enter a valid Canadian postal code.',
      success: false,
    }, 400);

    expect(getCheckoutAddressError(error)).toMatchObject({
      code: 'ADDRESS_INVALID',
      field: 'postalCode',
      message: 'Enter a valid Canadian postal code.',
    });
  });

  it('ignores fields that are not shipping address fields', () => {
    const error = createAxiosError({
      code: 400,
      errors: { code: 'ADDRESS_INVALID', message: 'Unknown', fieldErrors: { secret: 'ADDRESS_INVALID' } },
      success: false,
    }, 400);

    expect(getCheckoutAddressError(error)?.field).toBeUndefined();
  });
});

describe('getApiErrorNumber', () => {
  it('reads only numbers from the backend error', () => {
    const error = createAxiosError({
      code: 409,
      errors: { code: 'PRODUCT_VARIANT_STOCK_CHANGED', onHand: 0, reserved: '2' },
      message: 'Stock changed.',
      success: false,
    }, 409);

    expect(getApiErrorNumber(error, 'onHand')).toBe(0);
    expect(getApiErrorNumber(error, 'reserved')).toBeNull();
    expect(getApiErrorNumber(new Error('offline'), 'onHand')).toBeNull();
  });
});
