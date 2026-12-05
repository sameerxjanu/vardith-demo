#!/usr/bin/env node
// Builds evidence/vardith-evidence-pack-sample.pdf from the print page, using Playwright (Apache-2.0).
// The page reads data/eval.json and data/answers.json, so run this again after every real run.
//
//   npm install --no-save playwright && npx playwright install chromium
//   node tools/make-pdf.mjs [--root <served folder>] [--out <file.pdf>]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const root = path.resolve(arg('root', path.join(here, '..')));
const out = path.resolve(arg('out', path.join(here, '..', 'evidence', 'vardith-evidence-pack-sample.pdf')));
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const server = http.createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = path.join(root, pathname.endsWith('/') ? `${pathname}index.html` : pathname);
  if (!file.startsWith(root)) { response.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(body);
  } catch (err) {
    response.writeHead(404).end('not found');
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ colorScheme: 'light' });
  const problems = [];
  page.on('pageerror', (err) => problems.push(err.message));
  await page.goto(`http://127.0.0.1:${port}/evidence/index.html`);
  await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 15000 });
  const state = await page.evaluate(() => document.documentElement.dataset.ready);
  if (state !== 'true' || problems.length) throw new Error(`the print page did not load cleanly: ${problems.join('; ') || state}`);
  await page.evaluate(() => document.fonts.ready);
  const fixture = await page.evaluate(() => !document.getElementById('fixture-banner').hidden);
  await page.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true });
  console.log(`wrote ${out}${fixture ? '  (FIXTURE data: regenerate after the real run)' : ''}`);
} finally {
  await browser.close();
  server.close();
}
