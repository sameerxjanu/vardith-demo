// Load data/industries.json, and one industry's firm.json and corpus.json, from the site's own static
// assets. Each industry is fetched and indexed on first use, then kept for the life of the isolate,
// so nothing is bundled into the function and unused industries cost nothing.
import { INDUSTRY_PATTERN } from './config.js';
import { buildIndex } from './retrieve.js';

const cache = new Map(); // key -> promise

function once(key, load) {
  if (!cache.has(key)) {
    cache.set(key, load().catch((error) => {
      cache.delete(key); // try again on the next request
      throw error;
    }));
  }
  return cache.get(key);
}

async function fetchJson(env, request, path) {
  const response = await env.ASSETS.fetch(new URL(path, request.url));
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  if (!/json/i.test(response.headers.get('content-type') || '')) throw new Error(`${path}: not JSON`);
  return response.json();
}

async function loadIndustry(env, request, id) {
  const [firm, corpus] = await Promise.all([
    fetchJson(env, request, `/data/${id}/firm.json`),
    fetchJson(env, request, `/data/${id}/corpus.json`),
  ]);
  if (!Array.isArray(firm.users) || !Array.isArray(firm.matters) || !Array.isArray(corpus.docs)) {
    throw new Error(`data/${id}: firm.json or corpus.json does not follow SPEC.md`);
  }
  return { id, firm, index: buildIndex(corpus, firm.matters) };
}

/**
 * Returns { id, firm, index } for an industry id listed in data/industries.json, or null when the id is
 * not listed. A missing id means the first industry. Throws when the data cannot be read.
 */
export async function loadData(env, request, industry) {
  const list = await once('industries', () => fetchJson(env, request, '/data/industries.json'));
  const ids = Array.isArray(list) ? list.map((entry) => entry && entry.id).filter((id) => INDUSTRY_PATTERN.test(id)) : [];
  if (!ids.length) throw new Error('data/industries.json lists no industries');
  const id = industry === undefined || industry === null ? ids[0] : industry;
  if (typeof id !== 'string' || !ids.includes(id)) return null;
  return once(`industry:${id}`, () => loadIndustry(env, request, id));
}
