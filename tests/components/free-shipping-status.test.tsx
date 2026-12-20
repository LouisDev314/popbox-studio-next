import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FreeShippingStatus } from '@/components/cart/free-shipping-status';
import { DEFAULT_SHIPPING_SETTINGS } from '@/utils/shipping';

describe('FreeShippingStatus', () => {
  it('renders nothing while settings are loading, so it never repeats the Shipping row', () => {
    const { container } = render(<FreeShippingStatus mode="generic" settings={null} subtotalCents={5000} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('shows only the distance to nationwide free shipping before an address', () => {
    render(<FreeShippingStatus mode="generic" settings={{ ...DEFAULT_SHIPPING_SETTINGS }} subtotalCents={9198} />);

    expect(screen.getByText('You’re $57.02 away from free shipping across Canada.')).toBeInTheDocument();
    expect(screen.queryByText(/in Calgary/)).not.toBeInTheDocument();
  });

  it('drops the cents from whole-dollar amounts', () => {
    render(<FreeShippingStatus mode="generic" settings={{ ...DEFAULT_SHIPPING_SETTINGS }} subtotalCents={3900} />);

    expect(screen.getByText('You’re $110 away from free shipping across Canada.')).toBeInTheDocument();
  });

  it('says free shipping without repeating the threshold once the subtotal clears the nationwide one', () => {
    render(<FreeShippingStatus mode="generic" settings={{ ...DEFAULT_SHIPPING_SETTINGS }} subtotalCents={20000} />);

    expect(screen.getByText('Free shipping across Canada.')).toBeInTheDocument();
    expect(screen.queryByText(/\$149/)).not.toBeInTheDocument();
    expect(screen.queryByText(/unlocked/)).not.toBeInTheDocument();
  });

  it('uses the quote region for a charged quote', () => {
    render(<FreeShippingStatus
      mode="contextual"
      isFree={false}
      region="alberta"
      thresholdCents={8800}
      subtotalCents={5000}
      settings={{ ...DEFAULT_SHIPPING_SETTINGS }}
    />);

    expect(screen.getByText('You’re $38 away from free shipping in Alberta.')).toBeInTheDocument();
    expect(screen.queryByText(/in Calgary/)).not.toBeInTheDocument();
  });

  it('formats configurable thresholds from public shipping settings', () => {
    render(<FreeShippingStatus
      mode="generic"
      subtotalCents={0}
      settings={{
        ...DEFAULT_SHIPPING_SETTINGS,
        calgaryFreeShippingThresholdCents: 8123,
        albertaFreeShippingThresholdCents: 9345,
        freeShippingThresholdCents: 16789,
      }}
    />);

    expect(screen.getByText('You’re $167.89 away from free shipping across Canada.')).toBeInTheDocument();
  });

  it('uses backend-free status even without regional quote context', () => {
    render(<FreeShippingStatus mode="contextual" isFree={true} settings={null} />);

    expect(screen.getByText('Free shipping unlocked.')).toBeInTheDocument();
  });

  it('falls back to the general policy for a charged quote without region context', () => {
    render(<FreeShippingStatus mode="contextual" isFree={false} settings={{ ...DEFAULT_SHIPPING_SETTINGS }} />);

    expect(screen.getByText('Free shipping on orders over $149 across Canada.')).toBeInTheDocument();
  });
});
