// POST /api/ask: validate, rate limit, access check, topic gate, then a grounded answer as server-sent events.
import {
  AI_START_TIMEOUT_MS, GLOBAL_PER_DAY, GLOBAL_PER_MINUTE, MAX_OUTPUT_TOKENS, NO_ANSWER_TEXT, NOT_IN_SOURCES,
  TEMPERATURE, gateOptions, modelFor, offTopicText, refusalText,
} from './config.js';
import { loadData } from './data.js';
import { decide } from './pipeline.js';
import { buildPrompt, mapCitations, matterNames, systemPrompt } from './prompt.js';
import { createLimiter, maskIp, rateKey } from './ratelimit.js';
import { SSE_HEADERS, modelDeltas, sseFrame } from './sse.js';
import { isJson, parseBody, readCapped, sameOrigin, validateAsk } from './validate.js';

const fixedText = (run) => ({
  refused: refusalText(run.firm), off_topic: offTopicText(run.firm.firm.name), no_answer: NO_ANSWER_TEXT,
}[run.status]);
const UNAVAILABLE = { code: 'unavailable', message: 'Live answers are unavailable right now.' };
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

const defaultDeps = {
  limiter: createLimiter(),
  globalLimiter: createLimiter({ perMinute: GLOBAL_PER_MINUTE, perDay: GLOBAL_PER_DAY }),
  loadData,
  now: () => Date.now(),
  log: (entry) => console.log(JSON.stringify(entry)),
};

export function jsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...headers } });
}

function errorResponse(status, code, message, headers) {
  return jsonResponse(status, { ok: false, error: { code, message } }, headers);
}

async function checkRate(env, limiter, key, now) {
  const local = limiter(key, now);
  if (!local.ok || !env.RATE_LIMITER) return local;
  const { success } = await env.RATE_LIMITER.limit({ key }); // only when a Rate Limiting binding exists
  return success ? local : { ok: false, scope: 'minute', retryAfter: 60 };
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`model did not start within ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function distinctDocs(sources) {
  return [...new Set(sources.map((hit) => hit.doc))];
}

function closingEvents(run, status, text, citations) {
  const result = status === 'refused' ? 'refused' : 'allowed';
  const sources = run.sources.map(({ doc, para, score }, i) => ({ n: i + 1, doc, para, score }));
  return [
    ['citations', { citations, sources }],
    ['audit', {
      time: new Date(run.started).toISOString(), industry: run.industry, role: run.user.id, question: run.question,
      docs: distinctDocs(run.sources), result, blocked: run.blocked, mode: 'LIVE',
    }],
    ['done', { status, text, latency_ms: run.deps.now() - run.started, model: run.model }],
  ];
}

/** Yields [event, data] pairs for one question. The model is called only for status "answer". */
export async function* askEvents(run) {
  let outcome = 'aborted'; // stays "aborted" when the client goes away mid-stream
  let failure = null;
  try {
    if (run.status !== 'answer') {
      outcome = run.status;
      yield ['token', { text: fixedText(run) }];
      yield* closingEvents(run, run.status, fixedText(run), []);
      return;
    }
    let full = '';
    let held = '';
    let released = false;
    try {
      if (!run.env.AI) throw new Error('no AI binding');
      const result = await withTimeout(
        run.env.AI.run(run.model, {
          messages: [
            { role: 'system', content: systemPrompt(run.firm.firm.name) },
            { role: 'user', content: buildPrompt(run.question, run.sources, run.index.docs, matterNames(run.firm.matters)) },
          ],
          stream: true, max_tokens: MAX_OUTPUT_TOKENS, temperature: TEMPERATURE,
        }),
        AI_START_TIMEOUT_MS,
      );
      for await (const delta of modelDeltas(result)) {
        full += delta;
        if (released) {
          yield ['token', { text: delta }];
          continue;
        }
        // No citation, no answer: hold the text back until it cites a real source, so a reply that
        // never does (or says NOT_IN_SOURCES) is never shown.
        held += delta;
        if (held.includes(NOT_IN_SOURCES) || mapCitations(held, run.sources).citations.length === 0) continue;
        released = true;
        yield ['token', { text: held }];
      }
      if (!full.trim()) throw new Error('the model returned no text');
    } catch (error) {
      // Covers a failed call, a broken stream and the daily free allocation running out.
      outcome = 'error';
      failure = String(error && error.message ? error.message : error).slice(0, 200);
      yield ['error', UNAVAILABLE];
      return;
    }
    if (!released) {
      outcome = 'no_answer';
      yield ['token', { text: NO_ANSWER_TEXT }];
      yield* closingEvents(run, 'no_answer', NO_ANSWER_TEXT, []);
      return;
    }
    const mapped = mapCitations(full, run.sources);
    if (full.includes(NOT_IN_SOURCES)) { // said after a citation: the done event replaces the streamed text
      outcome = 'no_answer';
      yield* closingEvents(run, 'no_answer', NO_ANSWER_TEXT, []);
      return;
    }
    outcome = 'answered';
    yield* closingEvents(run, 'answered', mapped.text, mapped.citations);
  } finally {
    run.deps.log({
      time: new Date(run.started).toISOString(), evt: 'ask', industry: run.industry, role: run.user.id, session: run.session,
      result: outcome === 'refused' ? 'refused' : 'allowed', status: outcome,
      docs: distinctDocs(run.sources), blocked: run.blocked, blocked_docs: run.blockedDocs || [],
      model: run.status === 'answer' ? run.model : null,
      latency_ms: run.deps.now() - run.started, ip: run.ip, ...(failure ? { error: failure } : {}),
    });
  }
}

function sseResponse(events) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async pull(controller) {
      const { value, done } = await events.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(sseFrame(value[0], value[1])));
    },
    async cancel() {
      await events.return();
    },
  });
  return new Response(body, { status: 200, headers: SSE_HEADERS });
}

export async function handleAsk({ request, env }, overrides = {}) {
  const deps = { ...defaultDeps, ...overrides };
  const started = deps.now();
  const ip = maskIp(request.headers.get('cf-connecting-ip'));
  const reject = (status, code, message, headers) => {
    deps.log({ time: new Date(started).toISOString(), evt: 'ask', result: code, latency_ms: deps.now() - started, ip });
    return errorResponse(status, code, message, headers);
  };

  const address = request.headers.get('cf-connecting-ip');
  const limit = await checkRate(env, deps.limiter, rateKey(address), started);
  const tooMany = ({ scope, retryAfter }, who) => {
    const wait = scope === 'day' ? 'Try again tomorrow.' : 'Wait a minute and try again.';
    return reject(429, 'rate_limited', `Too many questions${who}. ${wait}`, { 'retry-after': String(retryAfter) });
  };
  if (!limit.ok) return tooMany(limit, '');
  if (!sameOrigin(request)) return reject(403, 'forbidden', 'Ask from the demo page.');
  if (!isJson(request)) return reject(415, 'unsupported_media_type', 'Send application/json.');
  const raw = await readCapped(request);
  if (raw === null) return reject(413, 'too_large', 'The request is too large.');
  const body = parseBody(raw);
  if (!body.ok) return reject(400, 'bad_request', body.message);

  let data;
  try {
    data = await deps.loadData(env, request, body.value.industry);
  } catch (error) {
    deps.log({ time: new Date(started).toISOString(), evt: 'ask', result: 'unavailable', error: String(error.message).slice(0, 200), ip });
    return errorResponse(503, UNAVAILABLE.code, UNAVAILABLE.message);
  }
  if (!data) return reject(400, 'bad_request', 'Choose one of the demo industries.');
  const valid = validateAsk(body.value, data.firm.users);
  if (!valid.ok) return reject(400, 'bad_request', valid.message);

  const { question, user, session } = valid.value;
  const decision = decide(question, user, data.firm, data.index, gateOptions(env));
  if (decision.status === 'answer') { // only model calls count towards the cap shared by all visitors
    const shared = deps.globalLimiter('all', started);
    if (!shared.ok) return tooMany(shared, ' from all visitors');
  }
  return sseResponse(askEvents({
    ...decision, question, user, session, ip, started, env, deps,
    firm: data.firm, index: data.index, industry: data.id, model: modelFor(env),
  }));
}

export function methodNotAllowed(allow) {
  return errorResponse(405, 'method_not_allowed', `Use ${allow}.`, { allow });
}
