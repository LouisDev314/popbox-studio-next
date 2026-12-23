import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StoreFooter } from '@/components/layout/store-footer';
import { renderWithProviders } from '../test-utils';

describe('StoreFooter', () => {
  it('renders social media links beneath the brand copy', () => {
    renderWithProviders(<StoreFooter />);

    expect(screen.getByAltText('PopBox Studio')).toHaveAttribute('src', expect.stringContaining('store-logo.png'));
    expect(screen.getByRole('link', { name: 'Follow PopBox Studio on TikTok' })).toHaveAttribute('href', 'https://www.tiktok.com/@popbox_studio');
    expect(screen.getByRole('link', { name: 'Follow PopBox Studio on Instagram' })).toHaveAttribute('href', 'https://www.instagram.com/popbox_studio/');
    expect(screen.getByRole('link', { name: 'Follow PopBox Studio on Facebook' })).toHaveAttribute('href', 'https://www.facebook.com/p/PopBox-Studio-61574809973184/');
  });

  it('uses second-level headings for its link groups, with no stray label', () => {
    renderWithProviders(<StoreFooter />);

    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent))
      .toEqual(['Shop', 'Support', 'Company', 'Legal']);
    expect(screen.queryByText('About PopBox Studio')).not.toBeInTheDocument();
  });
});
