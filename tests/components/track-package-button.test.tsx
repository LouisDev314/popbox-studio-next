import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TrackPackageButton } from '@/components/storefront/track-package-button';

describe('TrackPackageButton', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens the carrier page in a new tab and quietly copies the tracking number', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    render(<TrackPackageButton trackingNumber="LOCAL2000000CA" trackingUrl="https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=LOCAL2000000CA" />);

    const link = screen.getByRole('link', { name: /Track package/ });
    expect(link).toHaveAttribute('target', '_blank');
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);

    expect(writeText).toHaveBeenCalledWith('LOCAL2000000CA');
    await act(async () => {});
    expect(screen.queryByText('Tracking number copied.')).not.toBeInTheDocument();
  });

  it('offers to copy the number and confirms it when the carrier has no known tracking page', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    render(<TrackPackageButton trackingNumber="ABC" trackingUrl={null} />);

    fireEvent.click(screen.getByRole('button', { name: 'Copy tracking number' }));

    expect(writeText).toHaveBeenCalledWith('ABC');
    await waitFor(() => expect(screen.getByText('Tracking number copied.')).toBeInTheDocument());
  });

  it('renders nothing without a number or link', () => {
    const { container } = render(<TrackPackageButton trackingNumber={null} trackingUrl={null} />);

    expect(container).toBeEmptyDOMElement();
  });
});
