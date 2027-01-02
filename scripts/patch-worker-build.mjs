import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// `pnpm build:cloudflare` runs this after OpenNext. See worker-pending-pages.mjs for the reason.
const SERVER_PATH = '.open-next/server-functions/default/handler.mjs';
const PENDING_PAGES = /(this\.schedulerFn\s*=\s*[\w$]+\s*[,;]\s*this\.pending\s*=\s*)new Map(?:\(\))?/g;

/** Makes each copy of Next's `Batcher` keep its pending pages per renderer. */
export function patchPendingPages(code) {
  let count = 0;
  const patched = code.replace(PENDING_PAGES, (_, assignment) => {
    count += 1;
    return `${assignment}globalThis.__popboxCreatePendingPages()`;
  });
  if (count === 0) {
    throw new Error('Next\'s Batcher was not found in the Worker build. Update scripts/patch-worker-build.mjs for this Next version.');
  }
  return { code: patched, count };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { code, count } = patchPendingPages(readFileSync(SERVER_PATH, 'utf8'));
  writeFileSync(SERVER_PATH, code);
  console.log(`Pending pages are kept per renderer (${count} places).`);
}
