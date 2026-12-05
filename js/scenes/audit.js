// Scene 04. Audit log: every question asked this session, newest first.
import { h, status, fmtTime } from '../dom.js';
import { getState, subscribe, logQuestion } from '../store.js';
import { answerFor, blockedCount, tourAsk, tourPermission } from '../data.js';

const SOURCE = { tour: 'Tour', picked: 'Prepared', typed: 'Typed', live: 'Live', approval: 'Approval' };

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

function docsCell(ctx, row) {
  if (row.outcome === 'none') return h('span', { class: 'docs-none', text: 'None. Outside the prepared set.' });
  const blocked = row.blocked ? `${row.blocked} blocked` : '';
  if (!row.docs.length) return h('span', { class: 'docs-none', text: ['None', blocked].filter(Boolean).join(' · ') });
  return h('div', {},
    h('div', { class: 'doc-chips' }, row.docs.map((id) =>
      h('button', { class: 'doc-chip', type: 'button', 'aria-label': `Open document ${id}`, onclick: () => ctx.openDoc(id, null), text: id }))),
    blocked && h('span', { class: 'docs-none', text: blocked }));
}

function rowEl(ctx, row, isNew) {
  const user = ctx.data.users.get(row.role);
  return h('tr', { class: isNew ? 'is-new' : null },
    h('td', { class: 'when mono', 'data-label': 'When' }, h('time', { datetime: row.at, text: fmtTime(row.at) })),
    h('td', { class: 'who', 'data-label': 'Who' }, h('b', { text: user?.name || row.role }), h('span', { text: user ? `${user.role}, ${user.group_label}` : '' })),
    h('td', { class: 'question', 'data-label': 'Request' }, h('span', { text: row.text }), row.note && h('span', { class: 'docs-none', text: ` ${row.note}` }), h('br'),
      h('span', { class: `tag${row.source === 'live' ? ' tag-live' : ''}`, text: SOURCE[row.source] || row.source })),
    h('td', { 'data-label': 'Documents used' }, docsCell(ctx, row)),
    h('td', { 'data-label': 'Outcome' }, status(row.outcome)));
}

export default {
  id: 'audit',
  nav: 'Audit log',
  title: () => 'Every question and every approval leaves a record',
  intro: () => 'Who asked, when, which documents the answer used, and whether access was allowed or refused. Your own questions and approvals join the log as you make them.',
  render(ctx, root) {
    seed(ctx.data);
    const tbody = h('tbody');
    const count = h('span', { class: 'mono-label mono-square' });
    let seen = new Set(getState().log.map((row) => row.id));

    function paint(log, animate) {
      tbody.replaceChildren(...log.map((row) => rowEl(ctx, row, animate && !seen.has(row.id))));
      seen = new Set(log.map((row) => row.id));
      const refused = log.filter((row) => row.outcome === 'refused').length;
      count.textContent = `${log.length} ${log.length === 1 ? 'entry' : 'entries'} this session · ${refused} refused`;
    }
    paint(getState().log, false);
    const unsubscribe = subscribe((state) => paint(state.log, true));

    root.append(
      h('div', { class: 'audit-tools' }, count,
        h('span', { class: 'mono muted', text: `Viewing as ${ctx.user().name}. Documents open under this person's access.` })),
      h('table', { class: 'audit-table' },
        h('caption', { class: 'sr-only', text: 'Audit log of questions and approvals in this session, newest first' }),
        h('thead', {}, h('tr', {}, ['When (UK time)', 'Who', 'Request', 'Documents used', 'Outcome'].map((label) => h('th', { scope: 'col', text: label })))),
        tbody));
    return { dispose: unsubscribe };
  },
};
