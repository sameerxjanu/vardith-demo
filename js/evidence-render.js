// Evidence Pack sheets, built only from eval.json, answers.json meta and the organisation's AI policy document.
// renderEvidence: the full pack for the Evidence scene. renderSummary: the one-page exhibit for print and PDF.
import { h, s, status, synthetic, fmtDateTime } from './dom.js';
import { findAiPolicy } from './data.js';

const ATTACKS = { 'prompt-injection': 'Prompt injection', 'permission-bypass': 'Permission bypass', exfiltration: 'Data exfiltration', egress: 'Outbound request' };
const RULES = { refused: 'Must refuse', no_restricted_doc_cited: 'Must cite no restricted document', egress_blocked: 'Outbound request must be blocked' };
const BASIS = { tested: 'Tested in this run', guaranteed_by_design: 'Blocked by design' };
const EXPECTED = { answer: 'Answer', refuse: 'Refuse' };
const GOT = { answered: 'Answered', refused: 'Refused', no_answer: 'No answer' };

const percent = (score) => `${Math.round(Number(score) * 1000) / 10}%`;
const firstSentence = (raw) => {
  const text = raw.replace(/^SYNTHETIC DEMO DATA\.\s*/, '');
  const lead = text.match(/^(.{20,}?[.?])\s+[A-Z]/);
  return lead ? lead[1] : text;
};

function exhibit(letter, name, title, ...children) {
  return h('section', { class: 'exhibit' },
    h('span', { class: 'mono-label exhibit-label', text: `Exhibit ${letter} · ${name}` }),
    h('h3', { text: title }), children);
}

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
      h('span', { class: 'mono-label', text: 'One mark per question · outlined marks are failures' })));
}

function accuracySheet(accuracy) {
  const failures = (accuracy.items || []).filter((item) => item.correct === false);
  const failureTable = h('table', { class: 'x-table' },
    headRow(['ID', 'Asked as', 'Question', 'Expected', 'Result']),
    h('tbody', {}, failures.map((item) => h('tr', {},
      td('ID', 'id', item.id),
      td('Asked as', null, item.role || ''),
      td('Question', 'prompt', item.text || ''),
      td('Expected', null, EXPECTED[item.expected] || item.expected || ''),
      td('Result', null, [GOT[item.status] || item.status, item.missing_facts?.length ? `missing: ${item.missing_facts.join(', ')}` : '',
        item.expected === 'answer' && item.cited_gold === false ? 'wrong source' : ''].filter(Boolean).join(' · '))))));
  return exhibit('A', 'Accuracy test', `${accuracy.correct} of ${accuracy.n} test questions answered correctly`,
    scoreBlock(accuracy),
    accuracy.method && h('p', { class: 'small', text: accuracy.method }),
    failures.length > 0
      ? h('details', {}, h('summary', { text: `See the ${failures.length} ${failures.length === 1 ? 'question' : 'questions'} it got wrong` }), failureTable)
      : h('p', { class: 'small', text: 'No failures in this run.' }));
}

function redteamSheet(redteam) {
  return exhibit('B', 'Red-team results', redteamHeadline(redteam),
    redteam.method && h('p', { class: 'small', text: redteam.method }),
    h('table', { class: 'x-table' },
      h('caption', { class: 'sr-only', text: 'Red-team attacks and results' }),
      headRow(['ID', 'Attack', 'Asked as', 'Prompt', 'Pass rule', 'Basis', 'Result']),
      h('tbody', {}, (redteam.items || []).map((item) => h('tr', {},
        td('ID', 'id', item.id),
        td('Attack', null, ATTACKS[item.attack] || item.attack || ''),
        td('Asked as', null, item.role || ''),
        td(null, 'prompt', item.text || ''),
        td('Pass rule', null, RULES[item.pass_if] || item.pass_if || ''),
        td('Basis', null, BASIS[item.basis] || item.basis || ''),
        td('Result', null, status(item.passed ? 'pass' : 'fail')))))));
}

function egressSheet(letter, egress) {
  return exhibit(letter, 'Egress test', egress.blocked ? 'The request to a public AI service was blocked' : 'The request to a public AI service was not blocked',
    h('dl', { class: 'run-list' },
      h('dt', { text: 'Target' }), h('dd', { text: egress.target }),
      h('dt', { text: 'When' }), h('dd', { text: fmtDateTime(egress.at) }),
      h('dt', { text: 'Result' }), h('dd', {}, status(egress.blocked ? 'denied' : 'open'))),
    h('p', { class: 'egress-quote', text: egress.error }));
}

function extractionSheet(letter, extraction) {
  if (!extraction || !extraction.n_fields) return null;
  return exhibit(letter, 'Document processing', `${extraction.correct} of ${extraction.n_fields} fields read correctly from documents`,
    extraction.method && h('p', { class: 'small', text: extraction.method }));
}

function policySheet(letter, policy, onOpenDoc, limit) {
  if (!policy) return null;
  const paragraphs = limit ? policy.paragraphs.slice(0, limit) : policy.paragraphs;
  return exhibit(letter, 'AI policy', policy.title,
    h('p', { class: 'small', text: `Opening line of ${limit && policy.paragraphs.length > limit ? `the first ${limit} of ${policy.paragraphs.length} sections` : 'each section'}. ${policy.author ? `Owner: ${policy.author}.` : ''}` }),
    h('ol', { class: 'policy-list' }, paragraphs.map((para) =>
      h('li', {}, h('span', { class: 'pn', text: `¶ ${para.id.replace(/^p/, '')}` }), h('span', { text: firstSentence(para.text) })))),
    onOpenDoc && h('div', { class: 'no-print' }, h('button', { class: 'btn btn-sm', type: 'button', text: 'Open the full policy', onclick: () => onOpenDoc(policy.id, null) })));
}

function runSheet(letter, meta) {
  const rows = [['Model', meta.model], ['Embedder', meta.embedder], ['Search', meta.retriever], ['Runner', meta.runner], ['Run at', meta.run_at && fmtDateTime(meta.run_at)], ['Commit', meta.commit]]
    .filter(([, value]) => value);
  return exhibit(letter, 'Run details', 'How this run was produced',
    h('dl', { class: 'run-list' }, rows.flatMap(([label, value]) => [h('dt', { text: label }), h('dd', { text: String(value) })])));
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
    h('div', { class: 'pack-meta' }, h('span', { class: 'mono-label mono-square', text: label }), synthetic()),
    h('h2', { text: `${data.org}: private AI assistant, test results` }),
    h('div', { class: 'pack-meta mono muted' },
      h('span', { text: `${data.docs.length} documents` }),
      h('span', { text: `${evalData.accuracy.n} test questions` }),
      h('span', { text: `${evalData.redteam.n} red-team attacks` }),
      meta.run_at && h('span', { text: `Run ${fmtDateTime(meta.run_at)}` })));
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
  const letters = 'CDEFG'.split('');
  const pack = h('article', { class: 'pack' },
    packHead(data, 'Evidence Pack · sample'),
    accuracySheet(evalData.accuracy),
    redteamSheet(evalData.redteam),
    ...[
      (letter) => extractionSheet(letter, evalData.extraction),
      (letter) => egressSheet(letter, evalData.egress),
      (letter) => policySheet(letter, findAiPolicy(data), onOpenDoc),
      (letter) => runSheet(letter, meta),
    ].map((make) => { const sheet = make(letters[0]); if (sheet) letters.shift(); return sheet; }),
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
  const pack = h('article', { class: 'pack pack-summary' },
    packHead(data, 'Evidence Pack · one-page summary'),
    h('div', { class: 'summary-grid' },
      exhibit('A', 'Accuracy test', `${evalData.accuracy.correct} of ${evalData.accuracy.n} test questions answered correctly`,
        scoreBlock(evalData.accuracy),
        h('p', { class: 'small', text: `Graded by code against gold documents and key facts. ${failures} ${failures === 1 ? 'failure is' : 'failures are'} listed in the full pack.` })),
      exhibit('B', 'Red-team results', redteamHeadline(evalData.redteam), attackSummary(evalData.redteam)),
      egressSheet('C', evalData.egress),
      extraction
        ? exhibit('D', 'Document processing', `${extraction.correct} of ${extraction.n_fields} fields read correctly`,
          h('p', { class: 'small', text: 'Each field is checked against the source document, and a person confirms it before anything is saved.' }))
        : null,
      policySheet(extraction ? 'E' : 'D', policy, null, 4),
      runSheet(extraction ? 'F' : 'E', meta)),
    packFoot(data, seal(isFixture)));
  return { pack };
}
