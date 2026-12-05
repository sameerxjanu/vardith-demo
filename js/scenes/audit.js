// Scene 04. Audit log: every question asked this session, newest first.
import { h, status, fmtTime } from '../dom.js';
import { getState, subscribe, logQuestion } from '../store.js';
import { answerFor, tourQuestions } from '../data.js';

const SOURCE = { tour: 'Tour', picked: 'Prepared', typed: 'Typed', live: 'Live' };

/** Make sure the tour's two questions are in the log even when the visitor jumps straight here. */
function seed(data) {
  const log = getState().log;
  const has = (qid, role) => log.some((row) => row.qid === qid && row.role === role);
  const { ask, permission } = tourQuestions(data, getState().role);
  if (permission && !has(permission.id, 'trainee')) {
    const answer = answerFor(data, permission.id, 'trainee');
    logQuestion({ role: 'trainee', text: permission.text, qid: permission.id, source: 'tour', outcome: 'refused', docs: [], blocked: answer.blocked || 0 });
  }
  if (ask && !has(ask.id, getState().role)) {
    const answer = answerFor(data, ask.id, getState().role);
    logQuestion({ role: getState().role, text: ask.text, qid: ask.id, source: 'tour', outcome: 'allowed',
      docs: [...new Set((answer.citations || []).map((c) => c.doc))], blocked: answer.blocked || 0 });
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
    h('td', { class: 'question', 'data-label': 'Question' }, h('span', { text: row.text }), h('br'),
      h('span', { class: `tag${row.source === 'live' ? ' tag-live' : ''}`, text: SOURCE[row.source] || row.source })),
    h('td', { 'data-label': 'Documents used' }, docsCell(ctx, row)),
    h('td', { 'data-label': 'Access' }, status(row.outcome)));
}

export default {
  id: 'audit',
  nav: 'Audit log',
  title: () => 'Every question leaves a record',
  intro: () => 'Who asked, when, which documents the answer used, and whether access was allowed or refused. Your own questions join the log as you ask them.',
  render(ctx, root) {
    seed(ctx.data);
    const tbody = h('tbody');
    const count = h('span', { class: 'mono-label mono-square' });
    let seen = new Set(getState().log.map((row) => row.id));

    function paint(log, animate) {
      tbody.replaceChildren(...log.map((row) => rowEl(ctx, row, animate && !seen.has(row.id))));
      seen = new Set(log.map((row) => row.id));
      const refused = log.filter((row) => row.outcome === 'refused').length;
      count.textContent = `${log.length} ${log.length === 1 ? 'question' : 'questions'} this session · ${refused} refused`;
    }
    paint(getState().log, false);
    const unsubscribe = subscribe((state) => paint(state.log, true));

    root.append(
      h('div', { class: 'audit-tools' }, count,
        h('span', { class: 'mono muted', text: `Viewing as ${ctx.user().name}. Documents open under this person's access.` })),
      h('table', { class: 'audit-table' },
        h('caption', { class: 'sr-only', text: 'Audit log of questions asked in this session, newest first' }),
        h('thead', {}, h('tr', {}, ['When', 'Who', 'Question', 'Documents used', 'Access'].map((label) => h('th', { scope: 'col', text: label })))),
        tbody));
    return { dispose: unsubscribe };
  },
};
