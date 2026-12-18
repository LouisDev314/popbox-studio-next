import type { ComponentProps } from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MobileSearchPanel } from '@/components/layout/mobile-search-panel';
import { renderWithProviders } from '../test-utils';

function renderMobileSearchPanel(overrides: Partial<ComponentProps<typeof MobileSearchPanel>> = {}) {
  const props: ComponentProps<typeof MobileSearchPanel> = {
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
    ...overrides,
  };

  renderWithProviders(<MobileSearchPanel {...props} />);

  return props;
}

describe('MobileSearchPanel', () => {
  it('renders quick picks as simple clickable rows without descriptions', () => {
    const props = renderMobileSearchPanel();

    const shopAllButton = screen.getByRole('button', { name: 'Shop all products' });
    const onePieceButton = screen.getByRole('button', { name: 'One Piece' });

    expect(screen.getByRole('button', { name: 'Ichiban Kuji' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dragon Ball' })).toBeInTheDocument();
    expect(screen.queryByText('Every active collectible in one place.')).not.toBeInTheDocument();
    expect(screen.queryByText('Top-hit anime with popular figures and merch.')).not.toBeInTheDocument();

    fireEvent.click(shopAllButton);
    fireEvent.click(onePieceButton);

    expect(props.onNavigate).toHaveBeenNthCalledWith(1, '/products');
    expect(props.onNavigate).toHaveBeenNthCalledWith(2, '/search/results?q=One%20Piece');
  });

  it('shows how many products match and offers every result, not just the suggestions', () => {
    const props = renderMobileSearchPanel({
      searchQuery: 'chii',
      autocompleteTotalCount: 2,
      autocompleteSuggestions: [
        { id: 'a', name: 'Ichiban Kuji CHIIKAWA: Public Bath', slug: 'public-bath', thumbnailUrl: null, priceCents: 2000, currency: 'CAD' },
        { id: 'b', name: 'Ichiban Kuji Chiikawa: Sweets Shop', slug: 'sweets-shop', thumbnailUrl: null, priceCents: 2000, currency: 'CAD' },
      ],
    });

    expect(screen.getByTestId('search-suggestions-count')).toHaveTextContent('2 results');

    fireEvent.click(screen.getByRole('button', { name: 'See all 2 results for “chii”' }));
    expect(props.onSeeAllResults).toHaveBeenCalledTimes(1);
  });

  it('says plainly when nothing matches', () => {
    renderMobileSearchPanel({ searchQuery: 'zzzz', autocompleteTotalCount: 0 });

    expect(screen.getByTestId('search-suggestions-count')).toHaveTextContent('0 results');
    expect(screen.getByText('No products match “zzzz”.')).toBeInTheDocument();
  });

  it('keeps the count hidden while suggestions are loading or unavailable', () => {
    renderMobileSearchPanel({ searchQuery: 'g', isAutocompletePending: true });
    expect(screen.getByTestId('search-suggestions-count')).toBeEmptyDOMElement();
  });

  it('points to a full search when suggestions are unavailable', () => {
    renderMobileSearchPanel({ searchQuery: 'g', isAutocompleteError: true });

    expect(screen.getByTestId('search-suggestions-count')).toBeEmptyDOMElement();
    expect(screen.getByText('Suggestions are unavailable right now.')).toBeInTheDocument();
    expect(screen.queryByText(/autocomplete/i)).not.toBeInTheDocument();
  });
});
