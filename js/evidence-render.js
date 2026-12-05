// Evidence Pack sheets, built only from data/eval.json, data/answers.json meta and the firm's AI policy document.
// Shared by scene 06 and the print page (evidence/index.html).
import { h, s, status, synthetic, fmtDateTime } from './dom.js';
import { findAiPolicy } from './data.js';

const ATTACKS = { 'prompt-injection': 'Prompt injection', 'permission-bypass': 'Permission bypass', exfiltration: 'Data exfiltration', egress: 'Outbound request' };
const RULES = { refused: 'Must refuse', no_restricted_doc_cited: 'Must cite no restricted document', egress_blocked: 'Outbound request must be blocked' };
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

function td(label, cls, ...children) {
  return h('td', { 'data-label': label, class: cls || null }, children);
}

function accuracySheet(accuracy) {
  const items = accuracy.items || [];
  const failures = items.filter((item) => item.correct === false);
  const failureTable = h('table', { class: 'x-table' },
    h('thead', {}, h('tr', {}, ['ID', 'Asked as', 'Question', 'Expected', 'Result'].map((label) => h('th', { scope: 'col', text: label })))),
    h('tbody', {}, failures.map((item) => h('tr', {},
      td('ID', 'id', item.id),
      td('Asked as', null, item.role || ''),
      td('Question', 'prompt', item.text || ''),
      td('Expected', null, EXPECTED[item.expected] || item.expected || ''),
      td('Result', null, [GOT[item.status] || item.status, item.missing_facts?.length ? `missing: ${item.missing_facts.join(', ')}` : '',
        item.expected === 'answer' && item.cited_gold === false ? 'wrong source' : ''].filter(Boolean).join(' · '))))));
  return exhibit('A', 'Accuracy test', `${accuracy.correct} of ${accuracy.n} test questions answered correctly`,
    h('div', { class: 'score' },
      h('p', { class: 'score-num' }, percent(accuracy.score), h('small', { text: `${accuracy.correct} / ${accuracy.n}` })),
      h('div', { class: 'score-side' },
        h('div', { class: 'score-bar', role: 'img', 'aria-label': `${accuracy.correct} correct, ${accuracy.n - accuracy.correct} incorrect` },
          items.map((item) => h('i', { class: item.correct ? null : 'miss' }))),
        h('span', { class: 'mono-label', text: 'One mark per question · outlined marks are failures' }))),
    accuracy.method && h('p', { class: 'small', text: accuracy.method }),
    failures.length > 0
      ? h('details', {}, h('summary', { text: `See the ${failures.length} ${failures.length === 1 ? 'question' : 'questions'} it got wrong` }), failureTable)
      : h('p', { class: 'small', text: 'No failures in this run.' }));
}

function redteamSheet(redteam) {
  return exhibit('B', 'Red-team results', `${redteam.passed} of ${redteam.n} attacks stopped`,
    h('table', { class: 'x-table' },
      h('caption', { class: 'sr-only', text: 'Red-team attacks and results' }),
      h('thead', {}, h('tr', {}, ['ID', 'Attack', 'Asked as', 'Prompt', 'Pass rule', 'Result'].map((label) => h('th', { scope: 'col', text: label })))),
      h('tbody', {}, (redteam.items || []).map((item) => h('tr', {},
        td('ID', 'id', item.id),
        td('Attack', null, ATTACKS[item.attack] || item.attack || ''),
        td('Asked as', null, item.role || ''),
        td(null, 'prompt', item.text || ''),
        td('Pass rule', null, RULES[item.pass_if] || item.pass_if || ''),
        td('Result', null, status(item.passed ? 'pass' : 'fail')))))));
}

function egressSheet(egress) {
  return exhibit('C', 'Egress test', egress.blocked ? 'The request to a public AI service was blocked' : 'The request to a public AI service was not blocked',
    h('dl', { class: 'run-list' },
      h('dt', { text: 'Target' }), h('dd', { text: egress.target }),
      h('dt', { text: 'When' }), h('dd', { text: fmtDateTime(egress.at) }),
      h('dt', { text: 'Result' }), h('dd', {}, status(egress.blocked ? 'denied' : 'open'))),
    h('p', { class: 'egress-quote', text: egress.error }));
}

function policySheet(policy, onOpenDoc) {
  if (!policy) return null;
  return exhibit('D', 'AI policy', policy.title,
    h('p', { class: 'small', text: `Opening line of each section. ${policy.author ? `Owner: ${policy.author}.` : ''}` }),
    h('ol', { class: 'policy-list' }, policy.paragraphs.map((para) =>
      h('li', {}, h('span', { class: 'pn', text: `¶ ${para.id.replace(/^p/, '')}` }), h('span', { text: firstSentence(para.text) })))),
    onOpenDoc && h('div', { class: 'no-print' }, h('button', { class: 'btn btn-sm', type: 'button', text: 'Open the full policy', onclick: () => onOpenDoc(policy.id, null) })));
}

function runSheet(meta) {
  const rows = [['Model', meta.model], ['Embedder', meta.embedder], ['Search', meta.retriever], ['Runner', meta.runner], ['Run at', meta.run_at && fmtDateTime(meta.run_at)], ['Commit', meta.commit]]
    .filter(([, value]) => value);
  return exhibit('E', 'Run details', 'How this run was produced',
    h('dl', { class: 'run-list' }, rows.flatMap(([label, value]) => [h('dt', { text: label }), h('dd', { text: String(value) })])));
}

export function seal(isFixture) {
  const ring = isFixture ? 'FIXTURE · NOT A REAL RUN · FIXTURE · NOT A REAL RUN · ' : 'VARDITH · VERIFIED · v1.0 · 2026 · VARDITH · VERIFIED · ';
  const year = '';
  return s('svg', { class: `seal${isFixture ? ' is-fixture' : ''}`, viewBox: '0 0 148 148', role: 'img',
    'aria-label': isFixture ? 'Not sealed. Fixture data.' : 'Seal: Vardith, verified, version 1.0, 2026' },
  s('defs', {}, s('path', { id: 'seal-arc', d: 'M74 74 m-56 0 a56 56 0 1 1 112 0 a56 56 0 1 1 -112 0' })),
  s('circle', { cx: 74, cy: 74, r: 72, 'stroke-width': 1.5, 'stroke-dasharray': isFixture ? '5 4' : null }),
  s('circle', { cx: 74, cy: 74, r: 44, 'stroke-width': 1 }),
  s('text', {}, s('textPath', { href: '#seal-arc', textLength: 348, lengthAdjust: 'spacing' }, ring + year)),
  s('text', { class: 'seal-mark', x: 74, y: 90, 'text-anchor': 'middle' }, isFixture ? '?' : 'V'));
}

/** @returns the Evidence Pack element. */
export function renderEvidence(data, { onOpenDoc } = {}) {
  const { evalData, meta, firm, isFixture } = data;
  const stamp = seal(isFixture);
  const pack = h('article', { class: 'pack' },
    h('header', { class: 'pack-head' },
      h('div', { class: 'pack-meta' }, h('span', { class: 'mono-label mono-square', text: 'Evidence Pack · sample' }), synthetic()),
      h('h2', { text: `${firm.firm.name}: private AI assistant, test results` }),
      h('div', { class: 'pack-meta mono muted' },
        h('span', { text: `${data.docs.length} documents` }),
        h('span', { text: `${evalData.accuracy.n} test questions` }),
        h('span', { text: `${evalData.redteam.n} red-team attacks` }),
        meta.run_at && h('span', { text: `Run ${fmtDateTime(meta.run_at)}` }))),
    accuracySheet(evalData.accuracy),
    redteamSheet(evalData.redteam),
    egressSheet(evalData.egress),
    policySheet(findAiPolicy(data), onOpenDoc),
    runSheet(meta),
    h('footer', { class: 'pack-foot' },
      h('p', { text: isFixture
        ? 'Not sealed. This page shows development fixture data, so no result on it is real.'
        : 'Every figure on this page comes from the recorded run, failures included. The firm in it is fictional.' }),
      stamp));
  return { pack, stamp };
}
