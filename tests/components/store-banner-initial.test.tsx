import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { StorefrontBanner } from '@/components/layout/store-banner';

describe('StorefrontBanner on the server', () => {
  it('is already in the first HTML, so it cannot push the page down later', () => {
    const html = renderToString(
      <QueryClientProvider client={new QueryClient()}>
        <StorefrontBanner
          initialBanner={{
            enabled: true,
            items: [{ id: '1', isActive: true, linkHref: null, linkLabel: null, message: 'Free shipping', sortOrder: 0 }],
          }}
        />
      </QueryClientProvider>,
    );

    expect(html).toContain('Free shipping');
  });
});
