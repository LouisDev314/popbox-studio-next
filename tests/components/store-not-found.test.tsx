import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StoreNotFound } from '@/components/store/store-not-found';

describe('StoreNotFound', () => {
  it('explains the dead link and offers a way back into the store', () => {
    render(<StoreNotFound />);

    expect(screen.getByRole('heading', { level: 1, name: 'We couldn’t find that page' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse products' })).toHaveAttribute('href', '/products');
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/');
  });
});
