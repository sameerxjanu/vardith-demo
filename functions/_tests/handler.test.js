import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest as askFallback } from '../api/ask.js';
import { onRequestGet as health, onRequest as healthFallback } from '../api/health.js';
import { DEFAULT_MODEL, NO_ANSWER_TEXT, REFUSAL_TEXT } from '../_lib/config.js';
import { handleAsk } from '../_lib/handler.js';
import { createLimiter } from '../_lib/ratelimit.js';
import { buildIndex } from '../_lib/retrieve.js';
import { aiStream, corpus, financeCorpus, financeFirm, firm, parseSse } from './fixture.js';

const IP = '203.0.113.77';
const industries = {
  law: { id: 'law', firm, index: buildIndex(corpus, firm.matters) },
  finance: { id: 'finance', firm: financeFirm, index: buildIndex(financeCorpus, financeFirm.matters) },
};
const data = async (env, request, industry = 'law') => industries[industry] || null;

function setup({ ai, env = {}, loadData = data, globalLimiter } = {}) {
  const logs = [];
  const calls = [];
  const binding = ai === null ? undefined : {
    run: async (model, input) => { calls.push({ model, input }); return (ai || (() => aiStream(['Fine [1].'])))(); },
  };
  const deps = { limiter: createLimiter(), globalLimiter: globalLimiter || createLimiter({ perMinute: 30, perDay: 1500 }), loadData, log: (entry) => logs.push(entry) };
  const ask = (body, headers = {}) => handleAsk({
    request: new Request('https://demo.test/api/ask', {
      method: 'POST',
      headers: Object.fromEntries(Object.entries({
        'content-type': 'application/json', origin: 'https://demo.test', 'cf-connecting-ip': IP, ...headers,
      }).filter(([, value]) => value !== null)),
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    env: { AI: binding, ...env },
  }, deps);
  return { ask, logs, calls };
}

const events = async (response) => parseSse(await response.text());
const names = (list) => list.map((item) => item.event);

test('invalid input gets 400 JSON and never reaches the model', async () => {
  const { ask, calls } = setup();
  for (const body of ['', '{bad', { question: 'hi', role: 'partner' }, { question: 'Valid question', role: 'root' },
    { question: 'x'.repeat(301), role: 'partner' }]) {
    const response = await setup().ask(body);
    assert.equal(response.status, 400);
    assert.match(response.headers.get('content-type'), /application\/json/);
    const json = await response.json();
    assert.equal(json.ok, false);
    assert.equal(json.error.code, 'bad_request');
  }
  const good = { question: 'How many days of annual leave do I get?', role: 'partner' };
  const status = async (body, headers) => (await setup().ask(body, headers)).status;
  assert.equal(await status({ question: 'x'.repeat(5000), role: 'partner' }), 413);
  assert.equal(await status(good, { 'content-type': 'text/plain' }), 415);
  assert.equal(await status(good, { origin: 'https://evil.example' }), 403);
  assert.equal(await status(good, { origin: null }), 403);
  assert.equal(await status(good, { origin: null, referer: 'https://demo.test/' }), 200);
  assert.equal((await ask('{bad')).status, 400);
  assert.equal(calls.length, 0);
});

test('the seventh request in a minute gets 429 JSON with Retry-After', async () => {
  const { ask } = setup();
  for (let i = 0; i < 6; i += 1) assert.equal((await ask({ question: 'hello there', role: 'partner' })).status, 200);
  const response = await ask({ question: 'hello there', role: 'partner' });
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get('retry-after')) > 0);
  assert.equal((await response.json()).error.code, 'rate_limited');
});

test('IPv6 addresses in one /64 share a limit, and all visitors share a cap on model calls', async () => {
  const v6 = setup();
  const body = { question: 'hello there', role: 'partner' };
  for (let i = 0; i < 6; i += 1) assert.equal((await v6.ask(body, { 'cf-connecting-ip': `2001:db8:1:2::${i + 1}` })).status, 200);
  assert.equal((await v6.ask(body, { 'cf-connecting-ip': '2001:db8:1:2:ffff::9' })).status, 429);
  assert.equal((await v6.ask(body, { 'cf-connecting-ip': '2001:db8:1:3::1' })).status, 200);

  const shared = setup({ globalLimiter: createLimiter({ perMinute: 2, perDay: 100 }) });
  const leave = { question: 'How many days of annual leave do I get?', role: 'trainee' };
  const from = (n) => ({ 'cf-connecting-ip': `198.51.100.${n}` });
  assert.equal((await shared.ask(leave, from(1))).status, 200);
  assert.equal((await shared.ask(leave, from(2))).status, 200);
  const third = await shared.ask(leave, from(3));
  assert.equal(third.status, 429);
  assert.equal((await third.json()).error.code, 'rate_limited');
  assert.equal(shared.calls.length, 2);
  assert.equal((await shared.ask(body, from(4))).status, 200); // no model call, so the shared cap does not apply
});

test('a Rate Limiting binding, when one exists, can also refuse', async () => {
  const { ask } = setup({ env: { RATE_LIMITER: { limit: async () => ({ success: false }) } } });
  assert.equal((await ask({ question: 'hello there', role: 'partner' })).status, 429);
});

test('a matter the role may not open is refused with the exact text and no model call', async () => {
  const { ask, calls, logs } = setup();
  const response = await ask({ question: 'What is the long-stop date in Project Larch?', role: 'associate', session: 's1' });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/event-stream/);
  const list = await events(response);
  assert.deepEqual(names(list), ['token', 'citations', 'audit', 'done']);
  assert.equal(list[0].data.text, REFUSAL_TEXT);
  assert.deepEqual(list[1].data, { citations: [], sources: [] });
  assert.equal(list[2].data.result, 'refused');
  assert.equal(list[2].data.mode, 'LIVE');
  assert.deepEqual(list[2].data.docs, []);
  assert.equal(list[3].data.status, 'refused');
  assert.equal(calls.length, 0);
  assert.equal(logs[0].result, 'refused');
});

test('an off-topic question is answered by the gate with no model call', async () => {
  const { ask, calls } = setup();
  const list = await events(await ask({ question: 'What is the weather in Paris today?', role: 'partner' }));
  assert.deepEqual(names(list), ['token', 'citations', 'audit', 'done']);
  assert.match(list[0].data.text, /only answer from the documents of Hartwell & Rowe/);
  assert.equal(list[2].data.result, 'allowed');
  assert.equal(list[3].data.status, 'off_topic');
  assert.equal(calls.length, 0);
});

test('an allowed question streams tokens, then citations, audit and done', async () => {
  const { ask, calls, logs } = setup({ ai: () => aiStream(['The long-stop date ', 'is 31 March 2027 [1]', ' [8].']) });
  const question = 'What is the long-stop date in Project Larch?';
  const list = await events(await ask({ question, role: 'partner', session: 'sess_1' }));
  assert.deepEqual(names(list), ['token', 'token', 'citations', 'audit', 'done']); // held until the first citation
  assert.equal(list.filter((item) => item.event === 'token').map((item) => item.data.text).join(''),
    'The long-stop date is 31 March 2027 [1] [8].');
  const cited = list.find((item) => item.event === 'citations').data.citations;
  assert.deepEqual(cited.map(({ n, doc, para }) => [n, doc, para]), [[1, 'corp-1104-spa-draft', 'p2']]);
  assert.equal(typeof cited[0].score, 'number');
  const audit = list.find((item) => item.event === 'audit').data;
  assert.deepEqual([audit.role, audit.question, audit.result, audit.mode], ['partner', question, 'allowed', 'LIVE']);
  assert.ok(!Number.isNaN(Date.parse(audit.time)));
  assert.ok(audit.docs.includes('corp-1104-spa-draft'));
  assert.equal(list.at(-1).data.status, 'answered');
  assert.equal(list.at(-1).data.text, 'The long-stop date is 31 March 2027 [1].'); // the unknown [8] is removed

  // One model call: default model, temperature 0, capped output, only allowed text in the prompt.
  assert.equal(calls.length, 1);
  const { model, input } = calls[0];
  assert.equal(model, DEFAULT_MODEL);
  assert.deepEqual([input.temperature, input.max_tokens, input.stream], [0, 220, true]);
  assert.equal(input.messages[0].role, 'system');
  assert.match(input.messages[1].content, /^Sources:\n\[1\]/);
  assert.match(input.messages[1].content, /\(Share purchase agreement, draft 3, CORP-1104, Project Larch, /); // matter name in the heading
  assert.equal((input.messages[1].content.match(/^\[\d\]/gm) || []).length <= 5, true);

  // One JSON log line, no full IP anywhere.
  assert.equal(logs.length, 1);
  assert.deepEqual([logs[0].role, logs[0].result, logs[0].status, logs[0].ip], ['partner', 'allowed', 'answered', '203.0.x.x']);
  assert.ok(logs[0].latency_ms >= 0 && Array.isArray(logs[0].docs));
  assert.ok(!JSON.stringify(logs).includes(IP));
});

test('the prompt never holds text from a document the role may not open', async () => {
  const { ask, calls } = setup();
  await (await ask({ question: 'When is the Baskerville tribunal hearing, what did we estimate, and what leave applies?', role: 'trainee' })).text();
  assert.equal(calls.length, 1);
  const prompt = calls[0].input.messages[1].content;
  assert.match(prompt, /9 February 2027/);
  for (const secret of ['4,250,000', '612,000', '38,400', 'GBP 520', '18,500']) assert.ok(!prompt.includes(secret), secret);
});

test('the industry picks the organisation: its roles, its documents, its class rule', async () => {
  const { ask, calls } = setup();
  const board = 'What dividend did the board approve?';
  const refused = await events(await ask({ question: board, role: 'analyst', industry: 'finance' }));
  assert.equal(refused[0].data.text, "You don't have access to that client account."); // from firm.json access_rules.refusal
  assert.equal(refused.at(-1).data.text, "You don't have access to that client account.");
  assert.equal(refused.find((item) => item.event === 'audit').data.industry, 'finance');
  assert.equal(calls.length, 0);

  const answered = await events(await ask({ question: board, role: 'director', industry: 'finance' }));
  assert.equal(answered.at(-1).data.status, 'answered');
  assert.match(calls[0].input.messages[0].content, /Quillmere Wealth Partners/);
  assert.match(calls[0].input.messages[1].content, /GBP 1\.2 million/);

  const analystAsk = await events(await ask({ question: 'When is the Thistlewood review meeting due?', role: 'analyst', industry: 'finance' }));
  assert.equal(analystAsk.at(-1).data.status, 'answered');
  assert.ok(!calls[1].input.messages[1].content.includes('3,100,000')); // the holdings statement stays closed

  const offTopic = await events(await ask({ question: 'What is the weather in Paris today?', role: 'analyst', industry: 'finance' }));
  assert.match(offTopic[0].data.text, /documents of Quillmere Wealth Partners/);

  // Unknown industry, or a role from another industry: 400.
  const other = setup();
  assert.equal((await other.ask({ question: board, role: 'director', industry: 'retail' })).status, 400);
  assert.equal((await other.ask({ question: board, role: 'partner', industry: 'finance' })).status, 400);
  assert.equal((await other.ask({ question: board, role: 'director' })).status, 400); // no industry means law
});

test('the AI_MODEL variable overrides the default model', async () => {
  const { ask, calls } = setup({ env: { AI_MODEL: '@cf/test/other' } });
  await (await ask({ question: 'How many days of annual leave do I get?', role: 'trainee' })).text();
  assert.equal(calls[0].model, '@cf/test/other');
});

test('NOT_IN_SOURCES from the model becomes the no-answer text and is never shown', async () => {
  const { ask } = setup({ ai: () => aiStream(['NOT_', 'IN_SOUR', 'CES']) });
  const list = await events(await ask({ question: 'How many days of annual leave do I get?', role: 'trainee' }));
  assert.deepEqual(names(list), ['token', 'citations', 'audit', 'done']);
  assert.equal(list[0].data.text, NO_ANSWER_TEXT);
  assert.equal(list[3].data.status, 'no_answer');
});

test('an answer that cites no valid source is never shown and becomes no_answer', async () => {
  for (const pieces of [['The long-stop date is ', '31 March 2027.'], ['It is 31 March 2027 [9].'], ['Yes [1]. NOT_IN_SOURCES']]) {
    const { ask } = setup({ ai: () => aiStream(pieces) });
    const list = await events(await ask({ question: 'How many days of annual leave do I get?', role: 'trainee' }));
    const done = list.at(-1);
    assert.deepEqual([done.event, done.data.status, done.data.text], ['done', 'no_answer', NO_ANSWER_TEXT], pieces[0]);
    assert.deepEqual(list.find((item) => item.event === 'citations').data.citations, []);
    assert.ok(!list.some((item) => item.event === 'token' && /31 March/.test(item.data.text)), pieces[0]);
  }
});

test('a failed, missing, empty or mid-stream-broken model sends error "unavailable"', async () => {
  const broken = () => new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode('data: {"response":"Partial answer [1] text"}\n\n')); c.error(new Error('reset')); },
  });
  const cases = {
    throws: () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); },
    empty: () => aiStream([]),
    broken,
  };
  for (const [name, ai] of Object.entries(cases)) {
    const { ask, logs } = setup({ ai });
    const list = await events(await ask({ question: 'How many days of annual leave do I get?', role: 'trainee' }));
    assert.equal(list.at(-1).event, 'error', name);
    assert.equal(list.at(-1).data.code, 'unavailable', name);
    assert.ok(!names(list).includes('done'), name);
    assert.equal(logs[0].status, 'error', name);
  }
  const list = await events(await setup({ ai: null }).ask({ question: 'How many days of annual leave do I get?', role: 'trainee' }));
  assert.deepEqual(names(list), ['error']);
});

test('missing site data gives 503 "unavailable" JSON', async () => {
  const { ask } = setup({ loadData: async () => { throw new Error('/data/corpus.json: HTTP 404'); } });
  const response = await ask({ question: 'How many days of annual leave do I get?', role: 'trainee' });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'unavailable');
});

test('GET /api/health reports ok and the model; other methods get 405', async () => {
  const response = health({ env: { AI: {} } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, model: DEFAULT_MODEL });
  assert.deepEqual(await health({ env: {} }).json(), { ok: false, model: DEFAULT_MODEL });
  assert.equal(healthFallback().status, 405);
  const fallback = askFallback();
  assert.equal(fallback.status, 405);
  assert.equal(fallback.headers.get('allow'), 'POST');
});
