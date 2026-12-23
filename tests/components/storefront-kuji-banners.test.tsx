import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StorefrontBottomCta } from '@/components/home/storefront-bottom-cta';
import { StorefrontKujiBanner } from '@/components/home/storefront-kuji-banner';

describe('StorefrontKujiBanner', () => {
  it('links to the Kuji guide with live text instead of text baked into an image', () => {
    render(<StorefrontKujiBanner />);

    const link = screen.getByRole('link', { name: /What is Ichiban Kuji\?.*How it works/ });

    expect(link).toHaveAttribute('href', '/ichiban-kuji');
    expect(screen.getByRole('heading', { name: 'What is Ichiban Kuji?' })).toBeInTheDocument();
  });
});

describe('StorefrontBottomCta', () => {
  it('sends shoppers to the Kuji listing from the PopBox banner', () => {
    render(<StorefrontBottomCta />);

    expect(screen.getByRole('heading', { name: 'Every ticket wins a prize.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse Kuji' })).toHaveAttribute('href', '/products?type=kuji');
    // The loose tickets are decoration: only the box itself is announced.
    expect(screen.getAllByRole('img')).toEqual([
      screen.getByRole('img', { name: 'PopBox Studio Kuji box filled with tickets' }),
    ]);
  });

  it('makes the whole button the link', () => {
    render(<StorefrontBottomCta />);

    expect(screen.getByRole('link', { name: 'Contact Us' })).toHaveAttribute('href', '/contact');
    expect(screen.getByRole('link', { name: 'Browse All' })).toHaveAttribute('href', '/products');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
