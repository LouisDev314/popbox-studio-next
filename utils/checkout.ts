import * as z from 'zod';
import {
  type ICartItem,
  type ICartInvalidItem,
  type IPurchasedLine,
} from '@/interfaces/cart';
import {
  type CanadianProvinceCode,
  type CheckoutCustomerInput,
  type CheckoutValidationResult,
  type CheckoutRequestBody,
  type ShippingAddress,
  type SuggestedShippingAddress,
} from '@/interfaces/checkout';
import { IOrderDetail, IOrderStatus } from '@/interfaces/order';
import { getCartLineKey } from '@/utils/cart';
import { CANADIAN_PHONE_INVALID_MESSAGE, normalizeCanadianPhone } from '@/utils/phone';

export const CHECKOUT_DRAFT_STORAGE_KEY = 'popbox-checkout-draft:v1';
export const CHECKOUT_ATTEMPT_STORAGE_KEY = 'popbox-checkout-attempt:v1';

/** Forgets the checkout this tab would otherwise reopen. */
export function clearSavedCheckoutAttempt(): void {
  try {
    window.sessionStorage.removeItem(CHECKOUT_ATTEMPT_STORAGE_KEY);
  } catch {
    // A retained key remains safe for the backend to reconcile.
  }
}

export const CHECKOUT_DETAILS_STORAGE_KEY = 'popbox-checkout-details:v1';

// Anything a shopper can type, finished or not. The form checks it again before it is used.
const savedCheckoutDetailsSchema = z.object({
  customerId: z.string().nullable(),
  customerNote: z.string(),
  email: z.string(),
  phone: z.string(),
  shippingAddress: z.object({
    fullName: z.string(),
    line1: z.string(),
    line2: z.string(),
    city: z.string(),
    province: z.string(),
    postalCode: z.string(),
  }),
});

type SavedCheckoutDetails = z.infer<typeof savedCheckoutDetailsSchema>;

/** The checkout form as this tab left it, so a reload or a trip to Stripe doesn't empty it. */
export function readSavedCheckoutDetails(): SavedCheckoutDetails | null {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(CHECKOUT_DETAILS_STORAGE_KEY) ?? 'null');
    return savedCheckoutDetailsSchema.safeParse(saved).data ?? null;
  } catch {
    return null;
  }
}

/** Kept in this tab only: other tabs can't read session storage, and it ends with the tab. */
export function saveCheckoutDetails(details: SavedCheckoutDetails): void {
  try {
    window.sessionStorage.setItem(CHECKOUT_DETAILS_STORAGE_KEY, JSON.stringify(details));
  } catch {
    // Without storage, the form only lasts until the page reloads.
  }
}

export function clearSavedCheckoutDetails(): void {
  try {
    window.sessionStorage.removeItem(CHECKOUT_DETAILS_STORAGE_KEY);
  } catch {
    // Nothing could have been saved either.
  }
}

const CLEANED_UP_ORDERS_STORAGE_KEY = 'popbox-cleaned-up-orders:v1';
const MAX_CLEANED_UP_ORDERS = 50;

function readCleanedUpOrders(): string[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(CLEANED_UP_ORDERS_STORAGE_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((publicId) => typeof publicId === 'string') : [];
  } catch {
    return [];
  }
}

/** Whether this order's items already left the cart, so opening its confirmation again can't touch a newer cart. */
export function isOrderCleanedUp(publicId: string): boolean {
  return readCleanedUpOrders().includes(publicId);
}

export function markOrderCleanedUp(publicId: string): void {
  try {
    window.localStorage.setItem(
      CLEANED_UP_ORDERS_STORAGE_KEY,
      JSON.stringify([...readCleanedUpOrders(), publicId].slice(-MAX_CLEANED_UP_ORDERS)),
    );
  } catch {
    // Without storage there is no saved cart to protect either.
  }
}

const FINALIZED_CHECKOUT_ORDER_STATUSES = new Set<IOrderStatus>([
  'paid',
  'packed',
  'shipped',
  'delivered',
  'paid_needs_attention',
]);

export const CANADIAN_PROVINCES: Array<{
  code: CanadianProvinceCode;
  label: string;
}> = [
  { code: 'AB', label: 'Alberta' },
  { code: 'BC', label: 'British Columbia' },
  { code: 'MB', label: 'Manitoba' },
  { code: 'NB', label: 'New Brunswick' },
  { code: 'NL', label: 'Newfoundland and Labrador' },
  { code: 'NS', label: 'Nova Scotia' },
  { code: 'NT', label: 'Northwest Territories' },
  { code: 'NU', label: 'Nunavut' },
  { code: 'ON', label: 'Ontario' },
  { code: 'PE', label: 'Prince Edward Island' },
  { code: 'QC', label: 'Quebec' },
  { code: 'SK', label: 'Saskatchewan' },
  { code: 'YT', label: 'Yukon' },
];

const CANADIAN_PROVINCE_CODES = new Set(CANADIAN_PROVINCES.map((province) => province.code));

export function isCanadianProvinceCode(value: string): value is CanadianProvinceCode {
  return CANADIAN_PROVINCE_CODES.has(value as CanadianProvinceCode);
}

// Mirrors the backend's postal rules (`src/services/checkout/address.ts`) for instant feedback only;
// the backend validates again and stays authoritative.
const CANADIAN_POSTAL_PATTERN = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTVWXYZ] ?\d[ABCEGHJ-NPRSTVWXYZ]\d$/;
const PROVINCES_BY_POSTAL_PREFIX: Record<string, CanadianProvinceCode> = {
  A: 'NL', B: 'NS', C: 'PE', E: 'NB', G: 'QC', H: 'QC', J: 'QC', K: 'ON', L: 'ON', M: 'ON', N: 'ON', P: 'ON',
  R: 'MB', S: 'SK', T: 'AB', V: 'BC', Y: 'YT', X0A: 'NU', X0B: 'NU', X0C: 'NU', X0E: 'NT', X0G: 'NT', X1A: 'NT',
};

export const CANADIAN_POSTAL_INVALID_MESSAGE = 'Enter a valid Canadian postal code, like T2P 1J9.';
export const CANADIAN_POSTAL_PROVINCE_MISMATCH_MESSAGE =
  'This postal code is in a different province. Check the postal code or province.';

function compactPostalCode(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]/g, '');
}

export function isCanadianPostalCode(value: string): boolean {
  const compact = compactPostalCode(value);
  return compact.length === 6 && CANADIAN_POSTAL_PATTERN.test(compact);
}

/** "t2p1j9" or "T2P-1J9" becomes "T2P 1J9"; anything that isn't a postal code is returned trimmed. */
export function formatCanadianPostalCode(value: string): string {
  if (!isCanadianPostalCode(value)) return value.trim();
  const compact = compactPostalCode(value);
  return `${compact.slice(0, 3)} ${compact.slice(3)}`;
}

/** The province a valid postal code belongs to, or null when it can't be told. */
export function getProvinceForPostalCode(value: string): CanadianProvinceCode | null {
  if (!isCanadianPostalCode(value)) return null;
  const compact = compactPostalCode(value);
  const prefix = compact.startsWith('X') ? compact.slice(0, 3) : compact[0];
  return PROVINCES_BY_POSTAL_PREFIX[prefix] ?? null;
}

function trimRequired(value: string | null | undefined): string {
  return value?.trim() ?? '';
}

function trimOptional(value: string | null | undefined): string | null {
  const trimmedValue = value?.trim() ?? '';

  return trimmedValue || null;
}

function normalizeCode(value: string | null | undefined): string {
  return trimRequired(value).toUpperCase();
}

function normalizeComparableText(value: string | null | undefined): string {
  return trimRequired(value)
    .toLowerCase()
    .replace(/[.,#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

type ComparableShippingAddress = Pick<
    CheckoutCustomerInput['shippingAddress'] | ShippingAddress,
    'city' | 'countryCode' | 'line1' | 'postalCode' | 'province'
  > & { line2?: string | null };

export function areShippingAddressesEquivalent(
  firstAddress: ComparableShippingAddress,
  secondAddress: ComparableShippingAddress,
): boolean {
  return (
    normalizeComparableText(firstAddress.line1) === normalizeComparableText(secondAddress.line1)
    && normalizeComparableText(firstAddress.line2) === normalizeComparableText(secondAddress.line2)
    && normalizeComparableText(firstAddress.city) === normalizeComparableText(secondAddress.city)
    && normalizeCode(firstAddress.province) === normalizeCode(secondAddress.province)
    && compactPostalCode(firstAddress.postalCode) === compactPostalCode(secondAddress.postalCode)
    && normalizeCode(firstAddress.countryCode) === normalizeCode(secondAddress.countryCode)
  );
}

export function shouldConfirmSuggestedAddress(
  submittedAddress: ComparableShippingAddress,
  suggestedAddress: SuggestedShippingAddress,
): boolean {
  return !areShippingAddressesEquivalent(submittedAddress, suggestedAddress);
}

// buildCheckoutRequest normalizes phones to E.164 before validation; invalid numbers fail here.
const canadianPhoneSchema = z.string().regex(/^\+1\d{10}$/, CANADIAN_PHONE_INVALID_MESSAGE);

const checkoutItemSchema = z.object({
  productId: z.string().uuid(),
  productVariantId: z.string().uuid().optional(),
  quantity: z.coerce.number().int().min(1).max(20),
});

const checkoutRequestSchema = z.object({
  billingSameAsShipping: z.literal(true),
  confirmedAddress: z.literal(true).optional(),
  customerNote: z.string().trim().max(200, 'Customer note must be 200 characters or fewer.').nullable().optional(),
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
  firstName: z.string().trim().min(1).max(120).nullable().optional(),
  lastName: z.string().trim().min(1).max(120).nullable().optional(),
  phone: canadianPhoneSchema,
  items: z.array(checkoutItemSchema).min(1).max(50),
  shippingAddress: z.object({
    fullName: z.string().trim().min(1, 'Full name is required.').max(240),
    line1: z.string().trim().min(1, 'Street address is required.').max(240),
    line2: z.string().trim().max(240).nullable().optional(),
    city: z.string().trim().min(1, 'City is required.').max(120),
    province: z.string()
      .trim()
      .min(1, 'Province is required.')
      .max(80)
      .refine(isCanadianProvinceCode, 'Choose a Canadian province or territory.'),
    postalCode: z.string()
      .trim()
      .min(1, 'Postal code is required.')
      .max(20)
      .refine(isCanadianPostalCode, CANADIAN_POSTAL_INVALID_MESSAGE),
    countryCode: z.string()
      .trim()
      .length(2)
      .refine((value) => value === 'CA', 'Country must be Canada.'),
    phone: canadianPhoneSchema.nullable().optional(),
  }),
});

const STRIPE_CHECKOUT_HOSTNAME = 'checkout.stripe.com';
const INVALID_CHECKOUT_URL_MESSAGE =
  'We couldn’t start checkout because the payment link was invalid. Please try again.';

export function isFinalizedCheckoutOrder(order: IOrderDetail): boolean {
  return FINALIZED_CHECKOUT_ORDER_STATUSES.has(order.status);
}

export function getPurchasedProductIdsFromOrder(order: IOrderDetail): string[] {
  return [...new Set(order.items.map((item) => item.productId))];
}

export function getPurchasedLinesFromOrder(order: IOrderDetail): IPurchasedLine[] {
  const lines = new Map<string, IPurchasedLine>();

  for (const item of order.items) {
    const identity = {
      productId: item.productId,
      variantId: item.productType === 'standard' ? item.variantId ?? null : null,
    };
    const key = getCartLineKey(identity);
    lines.set(key, { ...identity, quantity: (lines.get(key)?.quantity ?? 0) + item.quantity });
  }

  return [...lines.values()];
}

export function getInvalidCartItemsCheckoutMessage(invalidItems: ICartInvalidItem[]): string {
  if (invalidItems.length === 1) {
    return 'One cart item is no longer valid. Remove it before checking out.';
  }

  return 'Some cart items are no longer valid. Remove them before checking out.';
}

export function buildCheckoutRequest(
  items: ICartItem[],
  customer: CheckoutCustomerInput,
  options: { confirmedAddress?: boolean; includeCustomerNote?: boolean } = {},
): CheckoutValidationResult {
  const firstName = trimOptional(customer.firstName);
  const lastName = trimOptional(customer.lastName);
  const phone = normalizeCanadianPhone(customer.phone) ?? trimRequired(customer.phone);
  const shippingLine2 = trimOptional(customer.shippingAddress.line2);
  const rawShippingPhone = trimOptional(customer.shippingAddress.phone);
  const shippingPhone = normalizeCanadianPhone(rawShippingPhone) ?? rawShippingPhone;

  const payload: CheckoutRequestBody = {
    billingSameAsShipping: true,
    email: trimRequired(customer.email),
    phone,
    items: items.map((item) => ({
      productId: item.product.id,
      ...(item.product.productType === 'standard' && item.variant
        ? { productVariantId: item.variant.id }
        : {}),
      quantity: item.quantity,
    })),
    shippingAddress: {
      city: trimRequired(customer.shippingAddress.city),
      countryCode: normalizeCode(customer.shippingAddress.countryCode) as 'CA',
      fullName: trimRequired(customer.shippingAddress.fullName),
      line1: trimRequired(customer.shippingAddress.line1),
      line2: shippingLine2,
      phone: shippingPhone,
      postalCode: trimRequired(customer.shippingAddress.postalCode),
      province: normalizeCode(customer.shippingAddress.province) as CanadianProvinceCode,
    },
  };

  const hasInvalidVariantIdentity = items.some((item) => (
    (item.product.productType === 'standard' && !item.variant)
    || (item.product.productType === 'kuji' && item.variant !== null)
  ));

  if (hasInvalidVariantIdentity) {
    return {
      issues: ['Every standard cart item requires a selected variant.'],
      message: 'A cart item needs a valid variant selection. Remove it and choose the product again.',
      success: false,
    };
  }

  if (options.includeCustomerNote !== false) {
    payload.customerNote = trimOptional(customer.customerNote);
  }

  if (firstName) {
    payload.firstName = firstName;
  }

  if (lastName) {
    payload.lastName = lastName;
  }

  if (options.confirmedAddress === true) {
    payload.confirmedAddress = true;
  }

  const parsedPayload = checkoutRequestSchema.safeParse(payload);

  if (parsedPayload.success) {
    return {
      data: parsedPayload.data as CheckoutRequestBody,
      success: true,
    };
  }

  return {
    issues: parsedPayload.error.issues.map((issue) => issue.message),
    message: 'Your cart contains invalid checkout data. Remove the item and try again.',
    success: false,
  };
}

export function getValidatedCheckoutUrl(checkoutUrl: unknown): string {
  if (typeof checkoutUrl !== 'string' || !checkoutUrl.trim()) {
    throw new Error(INVALID_CHECKOUT_URL_MESSAGE);
  }

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(checkoutUrl);
  } catch {
    throw new Error(INVALID_CHECKOUT_URL_MESSAGE);
  }

  if (
    parsedUrl.protocol !== 'https:'
    || parsedUrl.hostname !== STRIPE_CHECKOUT_HOSTNAME
  ) {
    throw new Error(INVALID_CHECKOUT_URL_MESSAGE);
  }

  return parsedUrl.toString();
}

export function redirectToCheckout(checkoutUrl: string): void {
  window.location.assign(getValidatedCheckoutUrl(checkoutUrl));
}
