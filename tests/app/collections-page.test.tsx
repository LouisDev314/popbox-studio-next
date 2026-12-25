import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CollectionsPage from '@/app/(store)/collections/page';
import { GET as getLlmsText } from '@/app/llms.txt/route';
import { getPublicCollections, getPublicShippingSettings, getPublicTagFacets } from '@/lib/api/public-storefront';

vi.mock('@/lib/api/public-storefront', () => ({
  getPublicCollections: vi.fn(),
  getPublicShippingSettings: vi.fn(),
  getPublicTagFacets: vi.fn(),
  getPublicTags: vi.fn(),
}));

describe('pages that list every collection', () => {
  beforeEach(() => {
    vi.mocked(getPublicCollections).mockResolvedValue([
      { description: null, id: 'collection-2', isActive: true, name: 'Plush', slug: 'plush', sortOrder: 1 },
      { description: null, id: 'collection-1', isActive: true, name: 'Sanrio', slug: 'sanrio', sortOrder: 0 },
      { description: null, id: 'collection-3', isActive: false, name: 'Draft', slug: 'draft', sortOrder: 2 },
    ]);
    vi.mocked(getPublicTagFacets).mockResolvedValue([
      { id: 'tag-1', name: 'Kuromi', slug: 'kuromi', tagType: 'character', productCount: 7 },
      { id: 'tag-2', name: 'Hello Kitty', slug: 'hello-kitty', tagType: 'character', productCount: 20 },
      { id: 'tag-3', name: 'Naruto', slug: 'naruto', tagType: 'series', productCount: 1 },
      { id: 'tag-4', name: 'Sanrio', slug: 'sanrio', tagType: 'brand', productCount: 63 },
    ]);
    vi.mocked(getPublicShippingSettings).mockResolvedValue({
      currency: 'CAD',
      flatShippingCents: 1599,
      calgaryFreeShippingThresholdCents: 7700,
      albertaFreeShippingThresholdCents: 8800,
      freeShippingThresholdCents: 14900,
    });
  });

  it('groups the pages, biggest first, and leaves out empty groups', async () => {
    render(await CollectionsPage());

    const getHrefs = (name: string) => within(screen.getByRole('region', { name })).getAllByRole('link')
      .map((link) => link.getAttribute('href'));

    expect(getHrefs('Collections')).toEqual(['/collections/sanrio', '/collections/plush']);
    expect(getHrefs('Characters')).toEqual(['/collections/hello-kitty', '/collections/kuromi']);
    expect(screen.queryByRole('region', { name: 'Series' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Brands' })).not.toBeInTheDocument();
  });

  it('rejects when the data fails, so the last good page stays up', async () => {
    vi.mocked(getPublicTagFacets).mockRejectedValue(new Error('Unavailable'));

    await expect(CollectionsPage()).rejects.toThrow('Unavailable');
    await expect(getLlmsText()).rejects.toThrow('Unavailable');
  });

  it('writes the store facts and page links as plain text', async () => {
    const response = await getLlmsText();
    const text = await response.text();

    expect(response.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
    expect(text).toMatch(/^# PopBox Studio\n\n> /);
    expect(text).toContain('Shipping cost: $15.99 flat. Free from $77.00 in Calgary, $88.00 in the rest of Alberta and $149.00 in the rest of Canada.');
    expect(text).toMatch(/## Characters\n\n- \[Hello Kitty\]\(\S+\/collections\/hello-kitty\)/);
    expect(text).not.toContain('## Series');
    expect(text).not.toContain('Draft');
  });
});
