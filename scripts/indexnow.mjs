import { pathToFileURL } from 'node:url';
import axios from 'axios';

// Tells Bing and other IndexNow search engines (indexnow.org) which product pages changed.
// The key is public by design: the file at /<key>.txt proves the site sent the list.
const SITE_URL = 'https://www.popboxstudio.com';
const INDEXNOW_KEY = 'fa73c7fae0e0f226f554a7efbe1f0d10';
// The job runs daily. The extra hours cover a run that starts late.
const LOOKBACK_HOURS = 26;
const REQUEST_TIMEOUT_MS = 30_000;

/** The sitemap's addresses, or only those changed since the given time. */
export function listSitemapUrls(sitemap, changedSince) {
  return [...sitemap.matchAll(/<url>(.*?)<\/url>/gs)].flatMap(([, entry]) => {
    const url = entry.match(/<loc>(.*?)<\/loc>/)?.[1]?.replaceAll('&amp;', '&');
    const lastModified = Date.parse(entry.match(/<lastmod>(.*?)<\/lastmod>/)?.[1] ?? '');

    return url && (!changedSince || lastModified >= changedSince.getTime()) ? [url] : [];
  });
}

async function run() {
  const isFullList = process.argv.includes('--all');
  const { data: sitemap } = await axios.get(`${SITE_URL}/sitemap.xml`, {
    responseType: 'text',
    timeout: REQUEST_TIMEOUT_MS,
  });
  const urlList = listSitemapUrls(
    sitemap,
    isFullList ? undefined : new Date(Date.now() - LOOKBACK_HOURS * 60 * 60 * 1000),
  );

  if (urlList.length === 0) {
    console.log('No pages changed, so nothing was sent.');
    return;
  }

  if (process.argv.includes('--dry-run')) {
    console.log(`Would send ${urlList.length} pages:\n${urlList.join('\n')}`);
    return;
  }

  const { status } = await axios.post('https://api.indexnow.org/indexnow', {
    host: new URL(SITE_URL).host,
    key: INDEXNOW_KEY,
    keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
    urlList,
  }, { timeout: REQUEST_TIMEOUT_MS });

  console.log(`Sent ${urlList.length} pages (HTTP ${status}).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run();
}
