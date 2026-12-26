import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProductAssurance } from '@/components/product/product-assurance';

const shippingSettings = {
  currency: 'CAD',
  flatShippingCents: 1599,
  calgaryFreeShippingThresholdCents: 7700,
  albertaFreeShippingThresholdCents: 8800,
  freeShippingThresholdCents: 14900,
} as const;

function getRows() {
  return within(screen.getByRole('list', { name: 'Shipping and authenticity' }))
    .getAllByRole('listitem')
    .map((row) => row.textContent);
}

describe('ProductAssurance', () => {
  it('says it is authentic, when it ships and when shipping is free', () => {
    render(<ProductAssurance shippingSettings={shippingSettings} />);

    expect(getRows()).toEqual([
      'Authentic merchandise',
      'Will be shipped within 3–7 business days',
      'Free shipping from $77 in Calgary, $88 in Alberta and $149 across Canada',
    ]);
  });

  it('leaves out free shipping when the settings can’t be loaded', () => {
    render(<ProductAssurance shippingSettings={null} />);

    expect(getRows()).toEqual([
      'Authentic merchandise',
      'Will be shipped within 3–7 business days',
    ]);
  });
});
