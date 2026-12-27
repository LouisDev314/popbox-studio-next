import axios, { AxiosError, HttpStatusCode } from 'axios';
import {
  type IApiErrorDetails,
  type IApiValidationErrors,
  type IBaseApiResponse,
} from '@/interfaces/api-response';
import {
  type CanadianProvinceCode,
  type SuggestedShippingAddress,
} from '@/interfaces/checkout';
import { isCanadianProvinceCode } from '@/utils/checkout';
import { isRecord } from '@/utils/is-record';

export type CheckoutAddressErrorCode =
  | 'ADDRESS_CONFIGURATION_ERROR'
  | 'ADDRESS_COUNTRY_UNSUPPORTED'
  | 'ADDRESS_INVALID'
  | 'ADDRESS_NEEDS_CONFIRMATION'
  | 'ADDRESS_MANUAL_CONFIRMATION_REQUIRED'
  | 'ADDRESS_VALIDATION_RATE_LIMITED'
  | 'ADDRESS_VALIDATION_IN_PROGRESS'
  | 'ADDRESS_VALIDATION_UNAVAILABLE';

const CHECKOUT_ADDRESS_FIELDS = ['fullName', 'line1', 'line2', 'city', 'province', 'postalCode'] as const;
export type CheckoutAddressField = (typeof CHECKOUT_ADDRESS_FIELDS)[number];

interface ICheckoutAddressErrorDetails {
  code: CheckoutAddressErrorCode;
  message: string;
  suggestedAddress: SuggestedShippingAddress | null;
  addressProof?: string;
  /** The address field the backend blamed, so the form can mark it. */
  field?: CheckoutAddressField;
}

function isCheckoutAddressField(value: string): value is CheckoutAddressField {
  return (CHECKOUT_ADDRESS_FIELDS as readonly string[]).includes(value);
}

/** The backend's own field message for ADDRESS_INVALID (e.g. "Enter a valid Canadian postal code."). */
function getInvalidAddressField(errors: Record<string, unknown>): { field: CheckoutAddressField; message: string } | null {
  const message = getStringField(errors, 'message');
  const fieldErrors = errors.fieldErrors;
  if (!message || !isRecord(fieldErrors)) return null;

  const field = Object.keys(fieldErrors).find(isCheckoutAddressField);
  return field ? { field, message } : null;
}

const CHECKOUT_ADDRESS_ERROR_MESSAGES: Record<CheckoutAddressErrorCode, string> = {
  ADDRESS_CONFIGURATION_ERROR: 'Checkout is temporarily unavailable. Please try again later.',
  ADDRESS_COUNTRY_UNSUPPORTED: 'PopBox Studio currently only ships within Canada.',
  ADDRESS_INVALID: 'We could not validate this shipping address or product. Please check the street address, city, province and postal code, or the product availability.',
  ADDRESS_NEEDS_CONFIRMATION: 'Please confirm the corrected shipping address before checkout.',
  ADDRESS_MANUAL_CONFIRMATION_REQUIRED: 'Address verification is unavailable. Confirm the address you entered to continue.',
  ADDRESS_VALIDATION_RATE_LIMITED: 'Too many shipping address checks. Try again later.',
  ADDRESS_VALIDATION_IN_PROGRESS: 'This shipping address is already being checked. Try again shortly.',
  ADDRESS_VALIDATION_UNAVAILABLE: 'Address validation is temporarily unavailable. Please try again.',
};

export type AccountApiErrorCode =
  | 'ACCOUNT_BOOTSTRAP_UNAVAILABLE'
  | 'ACCOUNT_OWNERSHIP_CONFLICT'
  | 'AUTH_CHECKOUT_EMAIL_MISMATCH'
  | 'AUTH_REQUIRED'
  | 'AUTH_TOKEN_INVALID'
  | 'AUTH_VERIFIER_UNAVAILABLE'
  | 'CUSTOMER_ACCOUNT_REQUIRED'
  | 'EMAIL_NOT_VERIFIED';

const ACCOUNT_API_ERROR_CODES = new Set<AccountApiErrorCode>([
  'ACCOUNT_BOOTSTRAP_UNAVAILABLE',
  'ACCOUNT_OWNERSHIP_CONFLICT',
  'AUTH_CHECKOUT_EMAIL_MISMATCH',
  'AUTH_REQUIRED',
  'AUTH_TOKEN_INVALID',
  'AUTH_VERIFIER_UNAVAILABLE',
  'CUSTOMER_ACCOUNT_REQUIRED',
  'EMAIL_NOT_VERIFIED',
]);

export type ProductVariantErrorCode =
  | 'PRODUCT_VARIANT_DEFAULT_REQUIRED'
  | 'PRODUCT_VARIANT_DUPLICATE_NAME'
  | 'PRODUCT_VARIANT_DUPLICATE_SKU'
  | 'PRODUCT_VARIANT_HAS_ACTIVE_RESERVATIONS'
  | 'PRODUCT_VARIANT_HAS_HISTORY'
  | 'PRODUCT_VARIANT_MISMATCH'
  | 'PRODUCT_VARIANT_NOT_FOUND'
  | 'PRODUCT_VARIANT_OUT_OF_STOCK'
  | 'PRODUCT_VARIANT_REQUIRED'
  | 'PRODUCT_VARIANT_STOCK_CHANGED';

const PRODUCT_VARIANT_ERROR_MESSAGES: Record<ProductVariantErrorCode, string> = {
  PRODUCT_VARIANT_DEFAULT_REQUIRED: 'A standard product must keep one active default variant. Select another default first.',
  PRODUCT_VARIANT_DUPLICATE_NAME: 'Variant names must be unique for this product.',
  PRODUCT_VARIANT_DUPLICATE_SKU: 'This SKU is already used by another product or variant.',
  PRODUCT_VARIANT_HAS_ACTIVE_RESERVATIONS: 'This variant has active reservations and cannot be deleted. Deactivate it instead or retry later.',
  PRODUCT_VARIANT_HAS_HISTORY: 'This variant has order or reservation history and must be deactivated instead of deleted.',
  PRODUCT_VARIANT_MISMATCH: 'The selected variant does not belong to this product. Refresh and try again.',
  PRODUCT_VARIANT_NOT_FOUND: 'This variant no longer exists. Refresh and choose another variant.',
  PRODUCT_VARIANT_OUT_OF_STOCK: 'This variant does not have enough inventory available.',
  PRODUCT_VARIANT_REQUIRED: 'Choose a concrete product variant before continuing.',
  PRODUCT_VARIANT_STOCK_CHANGED: 'Stock changed while you were editing, so nothing was saved. Check the updated number, then save again.',
};

export function getApiErrorCode(error: unknown): string | null {
  if (!axios.isAxiosError(error)) {
    return null;
  }

  const responseData = error.response?.data;
  if (!isBaseApiResponse(responseData) || !isRecord(responseData.errors)) {
    return null;
  }

  return getStringField(responseData.errors, 'code') || null;
}

/** A number the backend returned next to an error code, e.g. the current stock. */
export function getApiErrorNumber(error: unknown, field: string): number | null {
  if (!axios.isAxiosError(error)) return null;

  const responseData = error.response?.data;
  if (!isBaseApiResponse(responseData) || !isRecord(responseData.errors)) return null;

  const value = responseData.errors[field];
  return typeof value === 'number' ? value : null;
}

export function getAccountApiErrorCode(error: unknown): AccountApiErrorCode | null {
  const code = getApiErrorCode(error);
  return code && ACCOUNT_API_ERROR_CODES.has(code as AccountApiErrorCode)
    ? code as AccountApiErrorCode
    : null;
}

export function getProductVariantErrorMessage(
  error: unknown,
  fallbackMessage: string,
): string {
  const code = getApiErrorCode(error);

  if (code && Object.prototype.hasOwnProperty.call(PRODUCT_VARIANT_ERROR_MESSAGES, code)) {
    return PRODUCT_VARIANT_ERROR_MESSAGES[code as ProductVariantErrorCode];
  }

  return getFriendlyErrorMessage(error, fallbackMessage);
}

export function getProductVariantErrorCode(
  error: unknown,
): ProductVariantErrorCode | null {
  const code = getApiErrorCode(error);

  return code && Object.prototype.hasOwnProperty.call(PRODUCT_VARIANT_ERROR_MESSAGES, code)
    ? code as ProductVariantErrorCode
    : null;
}

/** Codes about one cart item. The backend's message names the item, so shoppers see it as is. */
const CART_ITEM_ERROR_CODES = new Set(['CHECKOUT_ITEM_UNAVAILABLE', 'PRODUCT_VARIANT_OUT_OF_STOCK']);

export function getCartItemErrorMessage(error: unknown): string | null {
  const code = getApiErrorCode(error);
  return code && CART_ITEM_ERROR_CODES.has(code) ? getFriendlyErrorMessage(error) : null;
}

function getStringField(value: Record<string, unknown>, field: string): string {
  const fieldValue = value[field];

  return typeof fieldValue === 'string' ? fieldValue.trim() : '';
}

function isCheckoutAddressErrorCode(value: string): value is CheckoutAddressErrorCode {
  return Object.prototype.hasOwnProperty.call(CHECKOUT_ADDRESS_ERROR_MESSAGES, value);
}

function parseSuggestedShippingAddress(value: unknown): SuggestedShippingAddress | null {
  if (!isRecord(value)) {
    return null;
  }

  const line1 = getStringField(value, 'line1');
  const line2 = getStringField(value, 'line2');
  const city = getStringField(value, 'city');
  const province = getStringField(value, 'province').toUpperCase();
  const postalCode = getStringField(value, 'postalCode');
  const countryCode = getStringField(value, 'countryCode').toUpperCase();

  if (
    !line1
    || !city
    || !postalCode
    || countryCode !== 'CA'
    || !isCanadianProvinceCode(province)
  ) {
    return null;
  }

  return {
    city,
    countryCode: 'CA',
    line1,
    line2,
    postalCode,
    province: province as CanadianProvinceCode,
  };
}

export function getCheckoutAddressError(
  error: AxiosError<IBaseApiResponse<unknown>>,
): ICheckoutAddressErrorDetails | null {
  const errors = error.response?.data?.errors;

  if (!isRecord(errors)) {
    return null;
  }

  const code = getStringField(errors, 'code');

  if (!isCheckoutAddressErrorCode(code)) {
    return null;
  }

  const addressProof = getStringField(errors, 'addressProof');
  const proof = addressProof ? { addressProof } : {};

  if (code === 'ADDRESS_NEEDS_CONFIRMATION') {
    const suggestedAddress = parseSuggestedShippingAddress(errors.suggestedAddress);

    if (!suggestedAddress) {
      return {
        code: 'ADDRESS_VALIDATION_UNAVAILABLE',
        message: CHECKOUT_ADDRESS_ERROR_MESSAGES.ADDRESS_VALIDATION_UNAVAILABLE,
        suggestedAddress: null,
      };
    }

    return {
      code,
      message: CHECKOUT_ADDRESS_ERROR_MESSAGES[code],
      suggestedAddress,
      ...proof,
    };
  }

  const invalidField = code === 'ADDRESS_INVALID' ? getInvalidAddressField(errors) : null;
  if (invalidField) {
    return { code, message: invalidField.message, suggestedAddress: null, field: invalidField.field, ...proof };
  }

  return {
    code,
    message: CHECKOUT_ADDRESS_ERROR_MESSAGES[code],
    suggestedAddress: null,
    ...proof,
  };
}

/** Network or server failure: the customer's details are not the problem. */
export const CHECKOUT_QUOTE_UNREACHABLE_MESSAGE =
  'We couldn’t reach our pricing service. Your details look fine, so please try again.';

export function getCheckoutQuoteErrorMessage(
  error: AxiosError<IBaseApiResponse<unknown>>,
): string {
  const checkoutAddressError = getCheckoutAddressError(error);

  if (checkoutAddressError) {
    return checkoutAddressError.message;
  }

  const cartItemMessage = getCartItemErrorMessage(error);

  if (cartItemMessage) {
    return cartItemMessage;
  }

  if (getProductVariantErrorCode(error)) {
    return getProductVariantErrorMessage(
      error,
      'A selected variant is no longer available. Review your cart and try again.',
    );
  }

  if (!error.response || error.response.status >= HttpStatusCode.InternalServerError) {
    return CHECKOUT_QUOTE_UNREACHABLE_MESSAGE;
  }

  if (error.response.status === HttpStatusCode.TooManyRequests) {
    return 'Too many requests. Your details look fine, so please wait a few minutes and try again.';
  }

  return 'We couldn’t estimate tax for this address. Review your shipping details and try again.';
}

function collectValidationMessages(
  value: IApiValidationErrors | null | undefined,
  path = '',
): string[] {
  // Error bodies come off the wire, so nulls, numbers and booleans can appear at any depth.
  if (value === undefined || value === null) {
    return [];
  }

  if (typeof value === 'string') {
    return path ? [`${path}: ${value}`] : [value];
  }

  if (typeof value !== 'object') {
    return [];
  }

  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => {
      const nextPath = path && !isRecord(entry) ? `${path}[${index}]` : path;
      return collectValidationMessages(entry, nextPath);
    });
  }

  return Object.entries(value).flatMap(([key, entry]) => {
    const nextPath = path ? `${path}.${key}` : key;
    return collectValidationMessages(entry, nextPath);
  });
}

export function getFallbackApiErrorMessage(error: AxiosError): string {
  if (isTimeoutAxiosError(error)) {
    return 'The request timed out. Please try again.';
  }

  if (!error.response) {
    return 'We could not reach the service. Please try again.';
  }

  if (error.response.status >= HttpStatusCode.InternalServerError) {
    return 'The service is temporarily unavailable. Please try again.';
  }

  return error.message.trim() || 'Request failed.';
}

export function isTimeoutAxiosError(error: AxiosError): boolean {
  return error.code === 'ECONNABORTED' && error.message.toLowerCase().includes('timeout');
}

export function getApiErrorDetails(
  error: AxiosError<IBaseApiResponse<unknown>>,
  fallbackMessage = 'Request failed.',
): IApiErrorDetails {
  const response = error.response;
  const responseData = response?.data;
  const responseMessage = responseData?.message?.trim();
  const validationErrors = responseData?.errors;
  const validationMessages = collectValidationMessages(validationErrors);
  const status = response?.status;

  return {
    code: responseData?.code ?? status ?? HttpStatusCode.InternalServerError,
    message:
      responseMessage
      || validationMessages[0]
      || getFallbackApiErrorMessage(error)
      || fallbackMessage,
    validationErrors,
    validationMessages,
  };
}

/** Technical text that says nothing useful to a person, so the caller's own message is shown instead. */
function isTechnicalMessage(message: string): boolean {
  return /^(request failed with status code \d+|internal server error)$/i.test(message.trim());
}

export function getFriendlyErrorMessage(
  error: unknown,
  fallbackMessage = 'Something went wrong. Please try again.',
): string {
  if (error instanceof AxiosError) {
    const responseData = error.response?.data;
    const validationMessages = isBaseApiResponse(responseData)
      ? collectValidationMessages(responseData.errors)
      : [];
    const responseMessage = [responseData?.message, validationMessages[0]].find(
      (message) => typeof message === 'string' && message.trim() && !isTechnicalMessage(message),
    );

    if (responseMessage) {
      return responseMessage.trim();
    }

    if (error.response) {
      return fallbackMessage;
    }

    if (error.message === 'Network Error') {
      return 'Network error. Please check your connection.';
    }

    const fallbackApiMessage = getFallbackApiErrorMessage(error);

    return isTechnicalMessage(fallbackApiMessage)
      ? fallbackMessage
      : fallbackApiMessage;
  }

  return fallbackMessage;
}

export function isBaseApiResponse(value: unknown): value is IBaseApiResponse<unknown> {
  return (
    isRecord(value)
    && typeof value.message === 'string'
    && typeof value.success === 'boolean'
    && typeof value.code === 'number'
  );
}

/** The backend's answer for a checkout session nobody has paid for. */
export function isCheckoutNotPaidError(error: unknown): boolean {
  return getApiErrorCode(error) === 'CHECKOUT_NOT_PAID';
}
