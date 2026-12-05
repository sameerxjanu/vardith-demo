#!/usr/bin/env node
// Builds one one-page Evidence Pack PDF per industry (evidence/<id>.pdf) from the print page,
// using Playwright (Apache-2.0). The page reads data/<id>/eval.json and answers.json, so run this
// again after every real run.
//
//   npm install --no-save playwright && npx playwright install chromium
//   node tools/make-pdf.mjs [--root <served folder>] [--out <folder>] [--only <id>]
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const root = path.resolve(arg('root', path.join(here, '..')));
const outDir = path.resolve(arg('out', path.join(here, '..', 'evidence')));
const only = arg('only', null);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const SCALES = [1, 0.92, 0.85, 0.78, 0.7, 0.62];
const countPages = (pdf) => (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;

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

async function industryIds() {
  try {
    const list = JSON.parse(await readFile(path.join(root, 'data', 'industries.json'), 'utf8'));
    return list.map((item) => item.id);
  } catch (err) {
    return ['law']; // no industries.json yet
  }
}

async function makeOne(browser, port, id) {
  // Times on the page are UK time whatever machine builds the PDF.
  const context = await browser.newContext({ colorScheme: 'light', timezoneId: 'Europe/London', locale: 'en-GB' });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (err) => problems.push(err.message));
  try {
    await page.goto(`http://127.0.0.1:${port}/evidence/index.html?industry=${encodeURIComponent(id)}`);
    await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 15000 });
    const state = await page.evaluate(() => document.documentElement.dataset.ready);
    if (state !== 'true' || problems.length) throw new Error(problems.join('; ') || 'the print page reported a load error');
    await page.evaluate(() => document.fonts.ready);
    const fixture = await page.evaluate(() => !document.getElementById('fixture-banner').hidden);
    for (const scale of SCALES) {
      const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, scale });
      if (countPages(pdf) === 1) {
        await writeFile(path.join(outDir, `${id}.pdf`), pdf);
        console.log(`wrote evidence/${id}.pdf  (1 page, scale ${scale})${fixture ? '  FIXTURE data: regenerate after the real run' : ''}`);
        return true;
      }
    }
    throw new Error('the summary does not fit on one A4 page');
  } catch (err) {
    console.error(`skipped ${id}: ${err.message}`);
    return false;
  } finally {
    await context.close();
  }
}

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch();
let failed = 0;
try {
  const ids = only ? [only] : await industryIds();
  for (const id of ids) failed += (await makeOne(browser, server.address().port, id)) ? 0 : 1;
} finally {
  await browser.close();
  server.close();
}
process.exitCode = failed ? 1 : 0;
