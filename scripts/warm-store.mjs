import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import axios from 'axios';
import { listSitemapUrls } from './indexnow.mjs';

// Opens every store page once, so shoppers get a saved copy instead of waiting on the backend.
const SITE_URL = 'https://www.popboxstudio.com';
const REQUEST_TIMEOUT_MS = 30_000;
const PAUSE_MS = 200;

/** Opens the pages one at a time, because the backend is small. Returns those that failed twice. */
export async function openPages(urls, openPage, pauseMs = PAUSE_MS) {
  const openEach = async (list) => {
    const failed = [];
    for (const url of list) {
      try {
        await openPage(url);
      } catch (error) {
        console.warn(`${url}: ${error.message}`);
        failed.push(url);
      }
      await wait(pauseMs);
    }
    return failed;
  };

  return openEach(await openEach(urls));
}

async function run() {
  const client = axios.create({ responseType: 'text', timeout: REQUEST_TIMEOUT_MS });
  const { data: sitemap } = await client.get(`${SITE_URL}/sitemap.xml`);
  const urls = listSitemapUrls(sitemap);
  const startedAt = Date.now();
  const failed = await openPages(urls, (url) => client.get(url));

  console.log(`Opened ${urls.length - failed.length} of ${urls.length} pages in ${Math.round((Date.now() - startedAt) / 1000)} s.`);
  if (failed.length > 0) {
    console.error(`Failed twice:\n${failed.join('\n')}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run();
}
