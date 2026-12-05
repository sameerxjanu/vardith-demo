import { BODY_MAX_BYTES, QUESTION_MAX, QUESTION_MIN, SESSION_PATTERN } from './config.js';

const CONTROL_CHARS = /[\u0000-\u001f\u007f]+/g;

/** Read at most BODY_MAX_BYTES of the body. Returns null, and stops reading, when it is larger. */
export async function readCapped(request, maxBytes = BODY_MAX_BYTES) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  chunks.reduce((offset, chunk) => { bytes.set(chunk, offset); return offset + chunk.byteLength; }, 0);
  return new TextDecoder().decode(bytes);
}

/** A browser POST must come from this site: Origin (or, without it, Referer) on the request's own host. */
export function sameOrigin(request) {
  const host = new URL(request.url).host;
  const source = request.headers.get('origin') || request.headers.get('referer');
  if (!source) return false;
  try {
    return new URL(source).host === host;
  } catch {
    return false;
  }
}

export function isJson(request) {
  return /^application\/json\b/i.test(request.headers.get('content-type') || '');
}

/** Parse the raw request body. Returns { ok, value } or { ok: false, message }. */
export function parseBody(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return fail('Send a JSON body.');
  if (new TextEncoder().encode(raw).length > BODY_MAX_BYTES) return fail('The request is too large.');
  try {
    const value = JSON.parse(raw);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return fail('Send a JSON object.');
    return { ok: true, value };
  } catch {
    return fail('The body is not valid JSON.');
  }
}

/** Check { question, role, session } against the firm's users. Returns a clean copy. */
export function validateAsk(body, users) {
  if (typeof body.question !== 'string') return fail('Add a question.');
  const question = body.question.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
  if (question.length < QUESTION_MIN || question.length > QUESTION_MAX) {
    return fail(`The question must be ${QUESTION_MIN} to ${QUESTION_MAX} characters.`);
  }
  const user = typeof body.role === 'string' ? users.find((candidate) => candidate.id === body.role) : undefined;
  if (!user) return fail('Choose one of the demo roles.');
  const hasSession = body.session !== undefined && body.session !== null;
  if (hasSession && (typeof body.session !== 'string' || !SESSION_PATTERN.test(body.session))) {
    return fail('The session id is not valid.');
  }
  return { ok: true, value: { question, user, session: hasSession ? body.session : null } };
}

function fail(message) {
  return { ok: false, message };
}
