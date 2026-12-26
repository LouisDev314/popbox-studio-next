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
  return within(screen.getByRole('list', { name: 'Delivery and authenticity' }))
    .getAllByRole('listitem')
    .map((row) => row.textContent);
}

describe('ProductAssurance', () => {
  it('says when it arrives, what shipping costs and that it is authentic', () => {
    render(<ProductAssurance shippingSettings={shippingSettings} />);

    expect(getRows()).toEqual([
      'Ships from Calgary in 1–3 business days. Most orders arrive 3–10 business days after that.',
      'Shipping is $15.99, or free from $149.00 ($88.00 in Alberta, $77.00 in Calgary).',
      'Authentic merchandise.',
    ]);
  });

  it('leaves out the price of shipping when the settings can’t be loaded', () => {
    render(<ProductAssurance shippingSettings={null} />);

    expect(getRows()).toEqual([
      'Ships from Calgary in 1–3 business days. Most orders arrive 3–10 business days after that.',
      'Authentic merchandise.',
    ]);
  });
});
