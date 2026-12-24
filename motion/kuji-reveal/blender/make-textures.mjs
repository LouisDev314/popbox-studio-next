// Renders the print artwork in textures.html to PNG files in blender/tex/.
// Usage: node blender/make-textures.mjs   (from motion/kuji-reveal/)
// Needs Playwright; uses PLAYWRIGHT_PATH or the project's Playwright installation.
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const pwPath = process.env.PLAYWRIGHT_PATH || '@playwright/test';
const { chromium } = await import(pwPath);

const types = { '.html': 'text/html', '.png': 'image/png', '.woff2': 'font/woff2', '.js': 'text/javascript' };
const server = http.createServer(async (req, res) => {
  try {
    const p = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(root)) throw new Error('outside');
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' });
    res.end(await readFile(p));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const { port } = server.address();

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${port}/blender/textures.html`);
const tex = await page.evaluate(() => window.TEX);
await mkdir(join(here, 'tex'), { recursive: true });
for (const [name, url] of Object.entries(tex)) {
  await writeFile(join(here, 'tex', `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
  console.log('tex/' + name + '.png');
}
// The die-cut line of the ticket panel, 0-1 from the bottom left, for the geometry in scene.py.
await writeFile(join(here, 'tex', 'panel.json'), JSON.stringify(await page.evaluate(() => window.PANEL_OUTLINE)));
await browser.close();
server.close();
