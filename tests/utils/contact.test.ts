import { describe, expect, it } from 'vitest';
import { normalizeContactRequestBody } from '@/utils/contact';

describe('normalizeContactRequestBody', () => {
  it('omits empty optional fields before sending the request', () => {
    expect(normalizeContactRequestBody({
      email: ' customer@example.com ',
      firstName: ' Louis ',
      inquiryType: 'product-request',
      lastName: ' ',
      message: ' Hello from the storefront ',
      orderNumber: '',
      requestedSeries: ' Naruto ',
    })).toEqual({
      email: 'customer@example.com',
      firstName: 'Louis',
      inquiryType: 'product-request',
      message: 'Hello from the storefront',
      requestedSeries: 'Naruto',
    });
  });

  it.each([
    ['order-support', { orderNumber: 'PBX-AUDIT' }],
    ['shipping-support', { orderNumber: 'PBX-AUDIT' }],
    ['ticket-support', { orderNumber: 'PBX-AUDIT' }],
    ['product-request', { requestedSeries: 'Audit collection' }],
    ['general', {}],
  ] as const)('sends only relevant details for %s after the inquiry changes', (inquiryType, details) => {
    expect(normalizeContactRequestBody({
      email: 'customer@example.com',
      firstName: 'Louis',
      inquiryType,
      lastName: ' Example ',
      message: 'Hello from the storefront',
      orderNumber: ' PBX-AUDIT ',
      requestedSeries: ' Audit collection ',
    })).toEqual({
      email: 'customer@example.com',
      firstName: 'Louis',
      inquiryType,
      lastName: 'Example',
      message: 'Hello from the storefront',
      ...details,
    });
  });
});
