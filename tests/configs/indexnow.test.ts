import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { listSitemapUrls } from '../../scripts/indexnow.mjs';

const sitemap = `<urlset>
<url><loc>https://www.popboxstudio.com/products?type=kuji&amp;page=2</loc></url>
<url>
<loc>https://www.popboxstudio.com/products/new</loc>
<image:image><image:loc>https://www.popboxstudio.com/media/new.webp</image:loc></image:image>
<lastmod>2026-12-24T10:00:00.000Z</lastmod>
</url>
<url><loc>https://www.popboxstudio.com/products/old</loc><lastmod>2026-12-01T10:00:00.000Z</lastmod></url>
</urlset>`;

describe('IndexNow page list', () => {
  it('sends only pages changed since the last run', () => {
    expect(listSitemapUrls(sitemap, new Date('2026-12-24T00:00:00.000Z'))).toEqual(['https://www.popboxstudio.com/products/new']);
  });

  it('lists every page when asked to', () => {
    expect(listSitemapUrls(sitemap)).toEqual([
      'https://www.popboxstudio.com/products?type=kuji&page=2',
      'https://www.popboxstudio.com/products/new',
      'https://www.popboxstudio.com/products/old',
    ]);
  });

  it('has a public key file that matches the key it sends', () => {
    const key = readFileSync('scripts/indexnow.mjs', 'utf8').match(/INDEXNOW_KEY = '([0-9a-f]{32})'/)?.[1];

    expect(readFileSync(`public/${key}.txt`, 'utf8')).toBe(key);
  });
});
