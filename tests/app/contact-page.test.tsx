import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ContactPage from '@/app/(store)/contact/page';
import { renderWithProviders } from '../test-utils';

describe('contact page', () => {
  it('pre-fills the series request from a search that found nothing', async () => {
    renderWithProviders(await ContactPage({ searchParams: Promise.resolve({ series: '  Frieren  ' }) }));

    expect(screen.getByLabelText('Series / product wanted')).toHaveValue('Frieren');
  });

  it('starts empty without a series', async () => {
    renderWithProviders(await ContactPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByLabelText('Series / product wanted')).toHaveValue('');
  });
});
