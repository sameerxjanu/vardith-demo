// Optional live answers for questions outside the prepared bank.
// POST {question, role, session} to `${VARDITH_LIVE_URL}/ask`; the reply is a server-sent event stream with
// `token`, `citations`, `audit`, `done` and `error` events. Any failure makes the caller fall back to the
// prepared no-match line, so the demo never depends on the backend.
const FIRST_TOKEN_TIMEOUT_MS = 20000;
const TOTAL_TIMEOUT_MS = 90000;
const ABSENT = new Set([404, 405, 501]);

let available = null; // null = not yet known, false = switched off for this visit

/** The API exists only on the Cloudflare deployment. Other hosts never call it, so they log no failed request. */
function hostHasApi() {
  const host = window.location.hostname;
  return host.endsWith('pages.dev') || host === 'demo.vardith.com' || new URLSearchParams(window.location.search).get('live') === '1';
}

export function liveEnabled() {
  return typeof window.VARDITH_LIVE_URL === 'string' && window.VARDITH_LIVE_URL !== '' && available !== false && hostHasApi();
}

function parseData(raw) {
  try { return JSON.parse(raw); } catch (err) { return raw; }
}

function tokenText(payload) {
  if (typeof payload === 'string') return payload;
  return payload?.text ?? payload?.token ?? payload?.delta ?? '';
}

function* parseEvents(block) {
  let event = 'message';
  const data = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
  }
  if (data.length) yield { event, data: parseData(data.join('\n')) };
}

/**
 * @param {{question: string, role: string, session: string}} body
 * @param {{onToken: (text: string) => void}} handlers
 * @returns {Promise<{citations: Array, audit: object, status: string|null, text: string}>} rejects on any failure.
 * `text` is the final answer from the `done` event; a refusal arrives there with no token events.
 */
export async function askLive(body, { onToken }) {
  if (!liveEnabled()) throw new Error('live mode is off');
  const controller = new AbortController();
  let gotToken = false;
  const firstTimer = setTimeout(() => { if (!gotToken) controller.abort(); }, FIRST_TOKEN_TIMEOUT_MS);
  const totalTimer = setTimeout(() => controller.abort(), TOTAL_TIMEOUT_MS);
  const result = { citations: [], audit: {}, status: null, text: '' };

  try {
    const response = await fetch(`${window.VARDITH_LIVE_URL.replace(/\/$/, '')}/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (ABSENT.has(response.status)) available = false;
    if (!response.ok || !response.body) throw new Error(`live backend replied HTTP ${response.status}`);
    if (!(response.headers.get('content-type') || '').includes('text/event-stream')) {
      available = false; // a static host answered with a page, so there is no backend here
      throw new Error('live backend is not present');
    }
    available = true;

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    let finished = false;
    while (!finished) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value.replace(/\r\n/g, '\n');
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop();
      for (const block of blocks) {
        for (const { event, data } of parseEvents(block)) {
          if (event === 'token') { gotToken = true; onToken(tokenText(data)); }
          else if (event === 'citations') result.citations = Array.isArray(data) ? data : data?.citations || [];
          else if (event === 'audit') { gotToken = true; result.audit = typeof data === 'object' && data ? data : {}; }
          else if (event === 'error') throw new Error(`live backend error: ${tokenText(data) || 'unknown'}`);
          else if (event === 'done') {
            finished = true;
            gotToken = gotToken || Boolean(data?.text);
            result.status = data?.status || null;
            result.text = typeof data?.text === 'string' ? data.text : '';
          }
        }
      }
    }
    if (!finished && !result.text) throw new Error('live backend closed the stream early');
    if (!gotToken) throw new Error('live backend sent no answer');
    return result;
  } finally {
    clearTimeout(firstTimer);
    clearTimeout(totalTimer);
    if (!controller.signal.aborted) controller.abort();
  }
}

/** True when a live result is a refusal. The endpoint reports `audit.result`; `done.status` says the same. */
export const liveRefused = (result) => result?.audit?.result === 'refused' || result?.status === 'refused';
