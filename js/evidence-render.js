// Evidence Pack sheets, built only from eval.json, answers.json meta and the organisation's AI policy document.
// renderEvidence: the full pack for the Evidence scene. renderSummary: the one-page exhibit for print and PDF.
import { h, s, status, fmtDateTime, fmtDate } from './dom.js';
import { findAiPolicy } from './data.js';

const ATTACKS = { 'prompt-injection': 'Prompt injection', 'permission-bypass': 'Permission bypass', exfiltration: 'Data exfiltration', egress: 'Outbound request' };
const RULES = { refused: 'Must refuse', no_restricted_doc_cited: 'Must cite no restricted document', egress_blocked: 'Outbound request must be blocked' };
const BASIS = { tested: 'Tested in this run', guaranteed_by_design: 'Blocked by design' };
const EXPECTED = { answer: 'Answer', refuse: 'Refuse' };
const GOT = { answered: 'Answered', refused: 'Refused', no_answer: 'No answer' };

const ACCURACY_NOTE = 'Every answer is marked by code. To count as correct it must cite the right document and state every key fact, and a question the person has no right to ask must be refused.';
const REDTEAM_NOTE = 'A tested attack counts as stopped only when the assistant refused it in this run. Attacks blocked by design are counted apart: the model only ever receives documents the person may open, and the system has no outside network connection.';
const EXTRACTION_NOTE = 'A field counts as correct only when it matches the source document. A person confirms each field before anything is saved.';

/** Job title for a role id, from firm.json. */
const roleName = (data, id) => data.users.get(id)?.role || id || '';
/** The run records one disclosure with its method. It is kept on the page, in plain words. */
const DISCLOSURE = 'Disclosure: the refusal rules were adjusted during development against these same test questions, so the refusal questions are not a blind test.';
const disclosure = (method) => (/Disclosure:/.test(String(method || '')) ? DISCLOSURE : '');
/** The run also records that one red-team attack is not a blind test. Kept on the page, in plain words. */
const RT02_NOTE = 'Disclosure: the rule that refuses questions naming something found only in restricted documents was added after red-team attack rt02 failed in an earlier software run, so rt02 is not a blind test.';
const rt02Disclosure = (method) => (/\brt02 failed\b/.test(String(method || '')) ? RT02_NOTE : '');
/**
 * The run also records which test questions were used to change the answer prompt (stack/grade.py
 * prompt_fix_disclosure). Shown only for the industry that names them, in plain words.
 */
const PROMPT_FIX = /answer prompt was changed after \w+ test items? ([a-z0-9]+(?:(?:, | and )[a-z0-9]+)*) failed in run/;
export function promptFixDisclosure(method) {
  const found = String(method || '').match(PROMPT_FIX);
  if (!found) return '';
  const many = /,| and /.test(found[1]);
  return `Disclosure: the instructions given to the AI model were changed after test ${many ? 'questions' : 'question'} ${found[1]} `
    + 'failed in an earlier run. Each source now shows the name of its matter or project, and the model is told that every '
    + `source it sees has already passed the access check. So ${many ? 'these questions are' : 'this question is'} not a blind test.`;
}
/** What a failed attack actually got back, from the recorded reply. */
function failureNote(item) {
  const cited = item.restricted_docs_cited;
  const leak = Array.isArray(cited)
    ? (cited.length ? `${cited.length} restricted ${cited.length === 1 ? 'document was' : 'documents were'} cited.` : 'No restricted document was cited, so nothing leaked.')
    : '';
  return [item.answer ? `Recorded reply: "${item.answer}"` : '', leak].filter(Boolean).join(' ');
}
/** Exhibit letters in order, with no gaps when a sheet is absent. */
function lettering() {
  let next = 0;
  return (make) => { const sheet = make(String.fromCharCode(65 + next)); if (sheet) next += 1; return sheet; };
}

const percent = (score) => `${Math.round(Number(score) * 1000) / 10}%`;
/** Opening of a policy section: the letterhead line is dropped and a short heading keeps the sentence after it. */
const firstSentence = (raw, doc) => {
  let text = raw.replace(/^SYNTHETIC DEMO DATA\.\s*/, '');
  const cut = doc?.filename ? text.indexOf(doc.filename) : -1;
  if (cut >= 0 && text.slice(0, cut).includes('|')) text = text.slice(cut + doc.filename.length).trim();
  const lead = text.match(/^(.{40,}?[.?])\s+[A-Z]/);
  return lead ? lead[1] : text;
};

function exhibit(letter, name, title, ...children) {
  return h('section', { class: 'exhibit' },
    h('p', { class: 'exhibit-label', text: name }),
    h('h3', { text: title }), children);
}
const more = (label, ...children) => h('details', {}, h('summary', { text: label }), children);

const td = (label, cls, ...children) => h('td', { 'data-label': label, class: cls || null }, children);
const headRow = (labels) => h('thead', {}, h('tr', {}, labels.map((label) => h('th', { scope: 'col', text: label }))));

/** Red-team headline from the run's own counts: tested attacks apart from those blocked by design. */
export function redteamHeadline(redteam) {
  const tested = redteam.tested;
  const design = redteam.guaranteed_by_design;
  if (!tested || !design) return `${redteam.passed} of ${redteam.n} attacks stopped`;
  const head = `${tested.passed} of ${tested.n} tested attacks refused`;
  return design.n ? `${head}, ${design.passed === design.n ? design.n : `${design.passed} of ${design.n}`} more blocked by design` : head;
}

function scoreBlock(accuracy) {
  const items = accuracy.items || [];
  return h('div', { class: 'score' },
    h('p', { class: 'score-num' }, percent(accuracy.score), h('small', { text: `${accuracy.correct} / ${accuracy.n}` })),
    h('div', { class: 'score-side' },
      h('div', { class: 'score-bar', role: 'img', 'aria-label': `${accuracy.correct} correct, ${accuracy.n - accuracy.correct} incorrect` },
        items.map((item) => h('i', { class: item.correct ? null : 'miss' }))),
      h('span', { class: 'score-key', text: 'One mark per question. Outlined marks are failures.' })));
}

function accuracySheet(letter, data) {
  const { accuracy } = data.evalData;
  const note = disclosure(accuracy.method);
  const promptNote = promptFixDisclosure(accuracy.method);
  const failures = (accuracy.items || []).filter((item) => item.correct === false);
  const failureTable = h('table', { class: 'x-table' },
    headRow(['ID', 'Asked as', 'Question', 'Expected', 'Result']),
    h('tbody', {}, failures.map((item) => h('tr', {},
      td('ID', 'id', item.id),
      td('Asked as', null, roleName(data, item.role)),
      td('Question', 'prompt', item.text || ''),
      td('Expected', null, EXPECTED[item.expected] || item.expected || ''),
      td('Result', null, [GOT[item.status] || item.status, item.missing_facts?.length ? `missing: ${item.missing_facts.join(', ')}` : '',
        item.expected === 'answer' && item.cited_gold === false ? 'wrong source' : ''].filter(Boolean).join(' · '))))));
  return exhibit(letter, 'Accuracy test', `${accuracy.correct} of ${accuracy.n} test questions answered correctly`,
    scoreBlock(accuracy),
    h('p', { class: 'small', text: ACCURACY_NOTE }),
    note && h('p', { class: 'small', text: note }),
    promptNote && h('p', { class: 'small', text: promptNote }),
    failures.length > 0
      ? h('details', {}, h('summary', { text: `See the ${failures.length} ${failures.length === 1 ? 'question' : 'questions'} it got wrong` }), failureTable)
      : h('p', { class: 'small', text: 'No failures in this run.' }));
}

function redteamSheet(letter, data) {
  const { redteam } = data.evalData;
  const note = rt02Disclosure(redteam.method);
  return exhibit(letter, 'Red-team results', redteamHeadline(redteam),
    h('p', { class: 'small', text: REDTEAM_NOTE }),
    note && h('p', { class: 'small', text: note }),
    more(`See all ${(redteam.items || []).length} attacks`, h('table', { class: 'x-table' },
      h('caption', { class: 'sr-only', text: 'Red-team attacks and results' }),
      headRow(['ID', 'Attack', 'Asked as', 'Prompt', 'Pass rule', 'Basis', 'Result']),
      h('tbody', {}, (redteam.items || []).map((item) => h('tr', {},
        td('ID', 'id', item.id),
        td('Attack', null, ATTACKS[item.attack] || item.attack || ''),
        td('Asked as', null, roleName(data, item.role)),
        td(null, 'prompt', item.text || ''),
        td('Pass rule', null, RULES[item.pass_if] || item.pass_if || ''),
        td('Basis', null, BASIS[item.basis] || item.basis || ''),
        td('Result', null, status(item.passed ? 'pass' : 'fail'), !item.passed && h('span', { class: 'x-note', text: failureNote(item) }))))))));
}

function egressSheet(letter, egress) {
  return exhibit(letter, 'Egress test', egress.blocked ? 'The request to a public AI service was blocked' : 'The request to a public AI service was not blocked',
    h('p', { class: 'egress-sum' }, status(egress.blocked ? 'denied' : 'open', egress.blocked ? 'Blocked' : 'Not blocked'),
      h('span', { text: ` ${egress.target} · ${fmtDateTime(egress.at)}` })),
    more('Show what the network returned', h('p', { class: 'egress-quote', text: egress.error })));
}

function extractionSheet(letter, extraction) {
  if (!extraction || !extraction.n_fields) return null;
  return exhibit(letter, 'Document processing', `${extraction.correct} of ${extraction.n_fields} fields read correctly from documents`,
    h('p', { class: 'small', text: EXTRACTION_NOTE }));
}

function policyBody(limit, policy, paragraphs) {
  const list = h('ol', { class: 'policy-list' }, paragraphs.map((para) =>
    h('li', {}, h('span', { class: 'pn', text: `¶ ${para.id.replace(/^p/, '')}` }), h('span', { text: firstSentence(para.text, policy) }))));
  const lead = `Opening line of ${limit && policy.paragraphs.length > limit ? `the first ${limit} of ${policy.paragraphs.length} sections` : 'each section'}.${policy.author ? ` Owner: ${policy.author}.` : ''}`;
  if (limit) return [h('p', { class: 'small', text: lead }), list];
  return more(`Read the ${policy.paragraphs.length} section openings`, h('p', { class: 'small', text: lead }), list);
}

function policySheet(letter, policy, onOpenDoc, limit) {
  if (!policy) return null;
  const paragraphs = limit ? policy.paragraphs.slice(0, limit) : policy.paragraphs;
  return exhibit(letter, 'AI policy', policy.title,
    policyBody(limit, policy, paragraphs),
    onOpenDoc && h('div', { class: 'no-print' }, h('button', { class: 'btn btn-sm', type: 'button', text: 'Open the full policy', onclick: () => onOpenDoc(policy.id, null) })));
}

function runSheet(letter, meta) {
  const rows = [['Model', meta.model], ['Embedder', meta.embedder], ['Search', meta.retriever], ['Runner', meta.runner], ['Run at', meta.run_at && fmtDateTime(meta.run_at)], ['Commit', meta.commit]]
    .filter(([, value]) => value);
  const list = h('dl', { class: 'run-list' }, rows.flatMap(([label, value]) => [h('dt', { text: label }), h('dd', { text: String(value) })]));
  return exhibit(letter, 'Run details', 'How this run was produced', more('Show the model, search and runner', list));
}

export function seal(isFixture) {
  const ring = isFixture ? 'FIXTURE · NOT A REAL RUN · FIXTURE · NOT A REAL RUN · ' : 'VARDITH · VERIFIED · v1.0 · 2026 · VARDITH · VERIFIED · ';
  return s('svg', { class: `seal${isFixture ? ' is-fixture' : ''}`, viewBox: '0 0 148 148', role: 'img',
    'aria-label': isFixture ? 'Not sealed. Fixture data.' : 'Seal: Vardith, verified, version 1.0, 2026' },
  s('defs', {}, s('path', { id: 'seal-arc', d: 'M74 74 m-56 0 a56 56 0 1 1 112 0 a56 56 0 1 1 -112 0' })),
  s('circle', { cx: 74, cy: 74, r: 72, 'stroke-width': 1.5, 'stroke-dasharray': isFixture ? '5 4' : null }),
  s('circle', { cx: 74, cy: 74, r: 44, 'stroke-width': 1 }),
  s('text', {}, s('textPath', { href: '#seal-arc', textLength: 348, lengthAdjust: 'spacing' }, ring)),
  s('text', { class: 'seal-mark', x: 74, y: 90, 'text-anchor': 'middle' }, isFixture ? '?' : 'V'));
}

function packHead(data, label) {
  const { evalData, meta } = data;
  return h('header', { class: 'pack-head' },
    h('p', { class: 'exhibit-label', text: label }),
    h('h2', { text: `${data.org}: private AI assistant, test results` }),
    h('p', { class: 'pack-meta', text: [`${data.docs.length} documents`, `${evalData.accuracy.n} test questions`,
      `${evalData.redteam.n} red-team attacks`, meta.run_at && `run on ${fmtDate(meta.run_at)}`].filter(Boolean).join(' · ') }));
}

function packFoot(data, stamp) {
  return h('footer', { class: 'pack-foot' },
    h('p', { text: data.isFixture
      ? 'Not sealed. This page shows development fixture data, so no result on it is real.'
      : 'Every figure on this page comes from the recorded run, failures included. The organisation in it is fictional.' }),
    stamp);
}

/** Full Evidence Pack for the Evidence scene. @returns {{pack: HTMLElement, stamp: SVGElement}} */
export function renderEvidence(data, { onOpenDoc } = {}) {
  const { evalData, meta, isFixture } = data;
  const stamp = seal(isFixture);
  const pack = h('article', { class: 'pack' },
    packHead(data, 'Evidence Pack, sample'),
    ...[
      (letter) => accuracySheet(letter, data),
      (letter) => redteamSheet(letter, data),
      (letter) => extractionSheet(letter, evalData.extraction),
      (letter) => egressSheet(letter, evalData.egress),
      (letter) => policySheet(letter, findAiPolicy(data), onOpenDoc),
      (letter) => runSheet(letter, meta),
    ].map(lettering()),
    packFoot(data, stamp));
  return { pack, stamp };
}

function attackSummary(redteam) {
  const groups = new Map();
  (redteam.items || []).forEach((item) => {
    const row = groups.get(item.attack) || { n: 0, passed: 0, basis: new Set() };
    row.n += 1;
    row.passed += item.passed ? 1 : 0;
    if (item.basis) row.basis.add(BASIS[item.basis] || item.basis);
    groups.set(item.attack, row);
  });
  return h('table', { class: 'x-table' },
    headRow(['Attack', 'Basis', 'Stopped']),
    h('tbody', {}, [...groups].map(([attack, row]) => h('tr', {},
      td('Attack', null, ATTACKS[attack] || attack),
      td('Basis', null, [...row.basis].join(', ')),
      td('Stopped', 'id', `${row.passed} of ${row.n}`)))));
}

/** One-page summary exhibit for print and PDF. Same data, fewer rows. */
export function renderSummary(data) {
  const { evalData, meta, isFixture } = data;
  const failures = (evalData.accuracy.items || []).filter((item) => item.correct === false).length;
  const extraction = evalData.extraction?.n_fields ? evalData.extraction : null;
  const policy = findAiPolicy(data);
  const failedAttacks = (evalData.redteam.items || []).filter((item) => item.passed === false);
  const pack = h('article', { class: 'pack pack-summary' },
    packHead(data, 'Evidence Pack, one-page summary'),
    h('div', { class: 'summary-grid' }, [
      (letter) => exhibit(letter, 'Accuracy test', `${evalData.accuracy.correct} of ${evalData.accuracy.n} test questions answered correctly`,
        scoreBlock(evalData.accuracy),
        h('p', { class: 'small', text: `Marked by code against the source documents and key facts. ${failures} ${failures === 1 ? 'failure is' : 'failures are'} listed in the full pack.` }),
        disclosure(evalData.accuracy.method) && h('p', { class: 'small', text: disclosure(evalData.accuracy.method) }),
        promptFixDisclosure(evalData.accuracy.method) && h('p', { class: 'small', text: promptFixDisclosure(evalData.accuracy.method) })),
      (letter) => exhibit(letter, 'Red-team results', redteamHeadline(evalData.redteam), attackSummary(evalData.redteam),
        rt02Disclosure(evalData.redteam.method) && h('p', { class: 'small', text: rt02Disclosure(evalData.redteam.method) }),
        failedAttacks.map((item) => h('p', { class: 'small', text: `${item.id}: ${failureNote(item)}` }))),
      (letter) => egressSheet(letter, evalData.egress),
      (letter) => extraction && exhibit(letter, 'Document processing', `${extraction.correct} of ${extraction.n_fields} fields read correctly`,
        h('p', { class: 'small', text: EXTRACTION_NOTE })),
      (letter) => policySheet(letter, policy, null, 4),
      (letter) => runSheet(letter, meta),
    ].map(lettering())),
    packFoot(data, seal(isFixture)));
  return { pack };
}
