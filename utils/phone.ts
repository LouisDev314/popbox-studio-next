export const CANADIAN_PHONE_REQUIRED_MESSAGE = 'Phone number is required.';
export const CANADIAN_PHONE_INVALID_MESSAGE = 'Enter a valid Canadian phone number.';

// Mirrors the backend rule in popbox-studio-node/src/utils/phone.ts. Keep both area-code lists in sync.
// Canadian NANP area codes (geographic + Canadian non-geographic). Shared NANP toll-free codes are excluded.
const CANADIAN_AREA_CODES = new Set([
  // Alberta
  '368', '403', '587', '780', '825',
  // British Columbia
  '236', '250', '257', '604', '672', '778',
  // Manitoba
  '204', '431', '584',
  // New Brunswick
  '428', '506',
  // Newfoundland and Labrador
  '709', '879',
  // Nova Scotia and Prince Edward Island
  '782', '902',
  // Ontario
  '226', '249', '289', '343', '365', '382', '416', '437', '519', '548', '613', '647', '683', '705', '742', '753',
  '807', '905', '942',
  // Quebec
  '263', '354', '367', '418', '438', '450', '468', '514', '579', '581', '819', '873',
  // Saskatchewan
  '306', '474', '639',
  // Yukon, Northwest Territories, Nunavut
  '867',
  // Canadian non-geographic services
  '600', '622',
]);

const ALLOWED_PHONE_CHARACTERS = /^\+?[\d\s().-]+$/;
const NANP_NUMBER = /^[2-9]\d{2}[2-9]\d{6}$/;

function getCanadianPhoneDigits(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';

  if (!ALLOWED_PHONE_CHARACTERS.test(trimmed)) {
    return null;
  }

  let digits = trimmed.replace(/\D/g, '');

  if (digits.length === 11 && digits.startsWith('1')) {
    digits = digits.slice(1);
  } else if (trimmed.startsWith('+')) {
    return null;
  }

  if (!NANP_NUMBER.test(digits)) {
    return null;
  }

  const areaCode = digits.slice(0, 3);
  const exchange = digits.slice(3, 6);

  // N11 codes (411, 911, ...) are reserved service codes, not assignable exchanges.
  if (exchange.endsWith('11') || !CANADIAN_AREA_CODES.has(areaCode)) {
    return null;
  }

  return digits;
}

/** Returns the E.164 form (+1XXXXXXXXXX) sent to the backend, or null when the number is not a valid Canadian phone. */
export function normalizeCanadianPhone(value: string | null | undefined): string | null {
  const digits = getCanadianPhoneDigits(value);

  return digits ? `+1${digits}` : null;
}

/** Returns the display form "(780) 555-0100", or null when the number is not a valid Canadian phone. */
export function formatCanadianPhone(value: string | null | undefined): string | null {
  const digits = getCanadianPhoneDigits(value);

  return digits ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : null;
}
