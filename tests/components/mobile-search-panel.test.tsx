import type { ComponentProps } from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MobileSearchPanel } from '@/components/layout/mobile-search-panel';
import { renderWithProviders } from '../test-utils';

function baseProps(): ComponentProps<typeof MobileSearchPanel> {
  return {
    autocompleteSuggestions: [],
    isAutocompleteError: false,
    isAutocompletePending: false,
    onNavigate: vi.fn(),
    onSeeAllResults: vi.fn(),
    onSearchQueryChange: vi.fn(),
    onSearchSubmit: vi.fn((event) => event.preventDefault()),
    onSuggestionSelect: vi.fn(),
    searchInputId: 'mobile-search',
    searchQuery: '',
    setSearchQuery: vi.fn(),
  };
}

function renderMobileSearchPanel(overrides: Partial<ComponentProps<typeof MobileSearchPanel>> = {}) {
  const props = { ...baseProps(), ...overrides };

  renderWithProviders(<MobileSearchPanel {...props} />);

  return props;
}

describe('MobileSearchPanel', () => {
  it('builds quick picks from live collections instead of fixed searches', () => {
    const props = renderMobileSearchPanel({
      collectionLinks: [
        { href: '/collections/chiikawa', label: 'Chiikawa' },
        { href: '/collections/sanrio', label: 'Sanrio' },
        { href: '/collections/a', label: 'A' },
        { href: '/collections/b', label: 'B' },
        { href: '/collections/c', label: 'C' },
      ],
    });

    expect(screen.getByRole('button', { name: 'Ichiban Kuji' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'One Piece' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'C' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Shop all products' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chiikawa' }));

    expect(props.onNavigate).toHaveBeenNthCalledWith(1, '/products');
    expect(props.onNavigate).toHaveBeenNthCalledWith(2, '/collections/chiikawa');
  });

  it('labels the search field as a search box', () => {
    renderMobileSearchPanel();

    expect(screen.getByRole('searchbox', { name: 'Search products' })).toBeInTheDocument();
  });

  it('asks for more characters instead of suggesting for a one- or two-character query', () => {
    for (const searchQuery of ['g', 'go', ' go ']) {
      const { unmount } = renderWithProviders(
        <MobileSearchPanel {...baseProps()} searchQuery={searchQuery} isAutocompletePending />,
      );

      expect(screen.getByRole('status')).toHaveTextContent('Enter at least 3 characters to search.');
      expect(screen.queryByText('Suggestions')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Shop all products' })).not.toBeInTheDocument();
      unmount();
    }
  });

  it('suggests products without a count and links to every result', () => {
    const props = renderMobileSearchPanel({
      searchQuery: 'chii',
      autocompleteSuggestions: [
        { id: 'a', name: 'Ichiban Kuji CHIIKAWA: Public Bath', slug: 'public-bath', thumbnailUrl: null, priceCents: 2000, currency: 'CAD' },
        { id: 'b', name: 'Ichiban Kuji Chiikawa: Sweets Shop', slug: 'sweets-shop', thumbnailUrl: null, priceCents: 2000, currency: 'CAD' },
      ],
    });

    expect(screen.getByText('Suggestions')).toBeInTheDocument();
    expect(screen.queryByText(/\d+ results?/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'View all results' }));
    expect(props.onSeeAllResults).toHaveBeenCalledTimes(1);
  });

  it('says plainly when nothing matches', () => {
    renderMobileSearchPanel({ searchQuery: 'zzzz' });

    expect(screen.getByText('No products match “zzzz”.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'View all results' })).not.toBeInTheDocument();
  });

  it('shows placeholders while suggestions load', () => {
    renderMobileSearchPanel({ searchQuery: 'gojo', isAutocompletePending: true });

    expect(screen.getByRole('status', { name: 'Searching' })).toBeInTheDocument();
  });

  it('points to a full search when suggestions are unavailable', () => {
    renderMobileSearchPanel({ searchQuery: 'gojo', isAutocompleteError: true });

    expect(screen.getByText('Suggestions are unavailable right now.')).toBeInTheDocument();
    expect(screen.queryByText(/autocomplete/i)).not.toBeInTheDocument();
  });

  it('says a kuji suggestion is priced per ticket', () => {
    const suggestion = { slug: 's', thumbnailUrl: null, priceCents: 2000, currency: 'CAD' };
    renderMobileSearchPanel({
      searchQuery: 'gojo',
      autocompleteSuggestions: [
        { ...suggestion, id: '1', name: 'Gojo Kuji', productType: 'kuji' },
        { ...suggestion, id: '2', name: 'Gojo Plush', productType: 'standard' },
      ],
    });

    expect(screen.getByRole('button', { name: /Gojo Kuji/ })).toHaveTextContent('$20.00 / ticket');
    expect(screen.getByRole('button', { name: /Gojo Plush/ })).not.toHaveTextContent('ticket');
  });
});
