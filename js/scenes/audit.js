// Scene 04. Audit log: every question asked this session, newest first.
import { h, status, fmtTime } from '../dom.js';
import { getState, subscribe, logQuestion } from '../store.js';
import { answerFor, blockedCount, tourAsk, tourPermission } from '../data.js';


/** Make sure the tour's two questions are in the log even when the visitor jumps straight here. */
function seed(data) {
  const log = getState().log;
  const has = (qid, role) => log.some((row) => row.qid === qid && row.role === role);
  const test = tourPermission(data);
  const role = getState().role;
  const ask = tourAsk(data, role);
  if (test && !has(test.question.id, test.refused.id)) {
    const answer = answerFor(data, test.question.id, test.refused.id);
    logQuestion({ role: test.refused.id, text: test.question.text, qid: test.question.id, source: 'tour', outcome: 'refused', docs: [], blocked: blockedCount(answer) });
  }
  if (ask && !has(ask.id, role)) {
    const answer = answerFor(data, ask.id, role);
    logQuestion({ role, text: ask.text, qid: ask.id, source: 'tour', outcome: 'allowed',
      docs: [...new Set((answer.citations || []).map((c) => c.doc))], blocked: blockedCount(answer) });
  }
}

const SOURCE_WORDS = { tour: 'During the tour', picked: 'Picked from the list', typed: 'Typed by you', live: 'Typed by you, answered live', approval: 'Field approval' };

/** Documents used, blocked count and how the request came in, one click away. */
function details(ctx, row) {
  const titles = row.docs.map((id) => ctx.data.docsById.get(id));
  return h('details', { class: 'row-details' },
    h('summary', { text: 'Details' }),
    h('dl', {},
      h('dt', { text: 'Documents used' }),
      h('dd', {}, row.outcome === 'none' || !titles.length
        ? h('span', { text: row.outcome === 'none' ? 'None. Outside the prepared set.' : 'None' })
        : h('ul', { class: 'doc-links' }, titles.map((doc, i) => h('li', {},
          h('button', { class: 'doc-link', type: 'button', onclick: () => ctx.openDoc(row.docs[i], null), text: doc?.title || row.docs[i] }))))),
      row.blocked > 0 && [h('dt', { text: 'Held back by access rules' }), h('dd', { text: `${row.blocked} ${row.blocked === 1 ? 'document' : 'documents'}` })],
      h('dt', { text: 'How it was asked' }), h('dd', { text: SOURCE_WORDS[row.source] || row.source })));
}

function rowEl(ctx, row, isNew) {
  const user = ctx.data.users.get(row.role);
  return h('tr', { class: isNew ? 'is-new' : null },
    h('td', { class: 'when', 'data-label': 'Time' }, h('time', { datetime: row.at, text: fmtTime(row.at) })),
    h('td', { class: 'who', 'data-label': 'Person' }, h('b', { text: user?.name || row.role }), h('span', { text: user ? user.role : '' })),
    h('td', { class: 'question', 'data-label': 'Request' }, h('span', { text: row.text }), row.note && h('span', { class: 'muted', text: ` ${row.note}` }), details(ctx, row)),
    h('td', { class: 'outcome', 'data-label': 'Result' }, status(row.outcome)));
}

export default {
  id: 'audit',
  nav: 'Audit log',
  title: () => 'Every question and every approval leaves a record',
  intro: () => 'Your own questions and approvals appear here as you make them.',
  render(ctx, root) {
    seed(ctx.data);
    const tbody = h('tbody');
    const count = h('p', { class: 'audit-count' });
    let seen = new Set(getState().log.map((row) => row.id));

    function paint(log, animate) {
      tbody.replaceChildren(...log.map((row) => rowEl(ctx, row, animate && !seen.has(row.id))));
      seen = new Set(log.map((row) => row.id));
      const refused = log.filter((row) => row.outcome === 'refused').length;
      count.textContent = `${log.length} ${log.length === 1 ? 'entry' : 'entries'} this session, ${refused} refused`;
    }
    paint(getState().log, false);
    const unsubscribe = subscribe((state) => paint(state.log, true));

    root.append(
      count,
      h('table', { class: 'audit-table' },
        h('caption', { class: 'sr-only', text: 'Audit log of questions and approvals in this session, newest first' }),
        h('thead', {}, h('tr', {}, ['Time (UK)', 'Person', 'Request', 'Result'].map((label) => h('th', { scope: 'col', text: label })))),
        tbody));
    return { dispose: unsubscribe };
  },
};
