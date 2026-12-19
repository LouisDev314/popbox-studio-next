import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SearchPageClient from '@/app/(store)/search/search-page-client';

const push = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));
vi.mock('@/lib/analytics', () => ({ trackSearch: vi.fn() }));

describe('search page', () => {
  it('asks for three characters before it searches', () => {
    render(<SearchPageClient />);
    const input = screen.getByLabelText('Search products');
    const submit = screen.getByRole('button', { name: 'Search' });

    expect(submit).toBeDisabled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    fireEvent.change(input, { target: { value: 'go' } });
    expect(screen.getByRole('status')).toHaveTextContent('Enter at least 3 characters to search.');
    expect(input).toHaveAttribute('aria-describedby', 'search-query-hint');
    expect(submit).toBeDisabled();

    fireEvent.change(input, { target: { value: 'goj' } });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    fireEvent.click(submit);
    expect(push).toHaveBeenCalledWith('/search/results?q=goj');
  });
});
