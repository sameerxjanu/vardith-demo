// Load firm.json and corpus.json from the site's own static assets, once per isolate.
import { buildIndex } from './retrieve.js';

let cached = null;

async function fetchJson(env, request, path) {
  const response = await env.ASSETS.fetch(new URL(path, request.url));
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

async function load(env, request) {
  const [firm, corpus] = await Promise.all([
    fetchJson(env, request, '/data/firm.json'),
    fetchJson(env, request, '/data/corpus.json'),
  ]);
  if (!Array.isArray(firm.users) || !Array.isArray(firm.matters) || !Array.isArray(corpus.docs)) {
    throw new Error('firm.json or corpus.json does not follow SPEC.md');
  }
  return { firm, index: buildIndex(corpus, firm.matters) };
}

export function loadData(env, request) {
  if (!cached) {
    cached = load(env, request).catch((error) => {
      cached = null; // try again on the next request
      throw error;
    });
  }
  return cached;
}
