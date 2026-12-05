// Scene 04. Process a document: recorded field extraction with [n] paragraph citations.
// Every field waits for a person to Confirm or Edit it, and nothing is saved until all are confirmed.
import { h, status, synthetic, typeLabel, fmtDate, fileLine } from '../dom.js';
import { allowed } from '../acl.js';
import { logQuestion } from '../store.js';

const paraNumber = (id) => String(id || '').replace(/^p/, '');

function docSheet(data, doc) {
  const scope = doc.matter || data.groups.get(doc.group)?.name || doc.group;
  const paras = new Map();
  const list = h('div', { class: 'sheet-paras' }, doc.paragraphs.map((para) => {
    const el = h('div', { class: 'viewer-para', id: `sheet-${para.id}`, tabindex: '-1' },
      h('span', { class: 'pn', text: `¶ ${paraNumber(para.id)}` }), h('p', { text: para.text }));
    paras.set(para.id, el);
    return el;
  }));
  const el = h('section', { class: 'sheet', 'aria-label': 'Source document' },
    h('div', { class: 'sheet-head' },
      h('span', { class: 'mono-label mono-square', text: ['Exhibit', typeLabel(doc.type), scope].join(' · ') }), synthetic()),
    h('h2', { class: 'sheet-title', text: doc.title }),
    fileLine(doc),
    h('p', { class: 'mono muted', text: [doc.author, doc.date && fmtDate(doc.date), doc.id].filter(Boolean).join(' · ') }),
    list);
  function show(paraId) {
    paras.forEach((node, id) => node.classList.toggle('is-cited', id === paraId));
    const target = paras.get(paraId);
    if (target) { target.scrollIntoView({ block: 'center', behavior: 'smooth' }); target.focus({ preventScroll: true }); }
  }
  return { el, show };
}

function fieldCard(field, n, { onCite, onChange }) {
  const state = { value: field.value ?? '', status: 'waiting' };
  const card = h('li', { class: 'field' });

  function settle(next) {
    Object.assign(state, next);
    paint();
    onChange();
  }
  function paint() {
    const done = state.status !== 'waiting';
    card.classList.toggle('is-done', done);
    const cite = field.para && h('button', { class: 'cite', type: 'button', 'aria-label': `Show source ${n} for ${field.name}`, onclick: () => onCite(field.para), text: String(n) });
    card.replaceChildren(
      h('div', { class: 'field-top' }, h('span', { class: 'mono-label', text: field.name }), status(state.status)),
      h('p', { class: 'field-value' }, state.value ? h('span', { text: state.value }) : h('span', { class: 'muted', text: 'Not found in the document' }), cite),
      h('div', { class: 'field-actions' },
        done
          ? h('button', { class: 'btn btn-sm btn-quiet', type: 'button', text: 'Change', onclick: () => edit() })
          : [h('button', { class: 'btn btn-sm btn-primary', type: 'button', disabled: !state.value, text: 'Confirm', 'aria-label': `Confirm ${field.name}`,
              onclick: () => settle({ status: state.value === (field.value ?? '') ? 'confirmed' : 'edited' }) }),
            h('button', { class: 'btn btn-sm', type: 'button', text: 'Edit', 'aria-label': `Edit ${field.name}`, onclick: () => edit() })]));
  }
  function edit() {
    const input = h('input', { class: 'field-input', type: 'text', value: state.value, maxlength: '200', 'aria-label': `${field.name}, corrected value` });
    const save = () => {
      const value = input.value.trim();
      if (!value) { input.focus(); return; }
      settle({ value, status: value === (field.value ?? '') ? 'confirmed' : 'edited' });
    };
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); save(); } });
    card.replaceChildren(
      h('div', { class: 'field-top' }, h('span', { class: 'mono-label', text: field.name }), status('waiting', 'Editing')),
      input,
      h('div', { class: 'field-actions' },
        h('button', { class: 'btn btn-sm btn-primary', type: 'button', text: 'Save and confirm', onclick: save }),
        h('button', { class: 'btn btn-sm btn-quiet', type: 'button', text: 'Cancel', onclick: () => paint() })));
    input.focus();
  }
  paint();
  return { card, state };
}

function taskView(ctx, task, host) {
  const { data } = ctx;
  const user = data.users.get(task.role) || ctx.user();
  const doc = data.docsById.get(task.doc);
  const recorded = data.extractions.get(task.id);
  if (!allowed(user, doc)) {
    host.replaceChildren(h('p', { class: 'load-error', text: `${user.name} is not cleared for this document, so it was not processed.` }));
    return;
  }
  logQuestion({ role: user.id, text: task.title, qid: task.id, source: 'tour', outcome: 'allowed', docs: [doc.id], blocked: 0 });

  const sheet = docSheet(data, doc);
  const numbers = new Map();
  recorded.fields.forEach((field) => { if (field.para && !numbers.has(field.para)) numbers.set(field.para, numbers.size + 1); });
  const progress = h('p', { class: 'mono-label', role: 'status' });
  const saveBtn = h('button', { class: 'btn btn-ink', type: 'button', text: 'Save the record' });
  const saved = h('div', { class: 'process-saved', role: 'status' });
  let isSaved = false;

  function refresh() {
    const done = cards.filter((item) => item.state.status !== 'waiting').length;
    progress.textContent = `${done} of ${cards.length} fields confirmed · nothing is saved yet`;
    saveBtn.disabled = done < cards.length;
    if (isSaved) { isSaved = false; saved.replaceChildren(); }
  }
  const cards = recorded.fields.map((field) => fieldCard(field, numbers.get(field.para), { onCite: sheet.show, onChange: () => refresh() }));
  saveBtn.addEventListener('click', () => {
    const edited = cards.filter((item) => item.state.status === 'edited').length;
    logQuestion({ role: user.id, text: `Approved ${cards.length} fields from ${doc.title}`, qid: null, source: 'approval', outcome: 'approved',
      docs: [doc.id], blocked: 0, note: edited ? `(${edited} corrected by hand)` : '' });
    isSaved = true;
    progress.textContent = `${cards.length} of ${cards.length} fields confirmed · saved`;
    saveBtn.disabled = true;
    saved.replaceChildren(status('approved', 'Saved'),
      h('span', { text: ` Approved by ${user.name}. Saved for this demo session only. ` }),
      h('a', { class: 'text-link', href: '#audit', text: 'See the approval in the audit log' }));
  });

  host.replaceChildren(h('div', { class: 'process' },
    sheet.el,
    h('section', { class: 'fields', 'aria-label': 'Extracted fields' },
      h('div', { class: 'fields-head' },
        h('span', { class: 'mono-label mono-square', text: `Recorded extraction · reviewed by ${user.name}, ${user.role}` }),
        h('h2', { text: task.title }), progress),
      h('ul', { class: 'field-list' }, cards.map((item) => item.card)),
      h('div', { class: 'fields-foot' }, saveBtn, saved))));
  refresh();
}

export default {
  id: 'process',
  nav: 'Process a document',
  title: () => 'Turn a document into fields, with a person approving each one',
  intro: () => 'The assistant reads the document and proposes each field with the paragraph it came from. A person confirms or corrects every field, and nothing is saved before that.',
  render(ctx, root) {
    const tasks = ctx.data.extractTasks;
    if (!tasks.length) {
      root.append(h('p', { class: 'process-empty', text: 'No document-processing task has been recorded for this industry yet.' }));
      return null;
    }
    const host = h('div');
    if (tasks.length > 1) {
      const tabs = tasks.map((task, i) => h('button', { class: 'btn btn-sm', type: 'button', 'aria-pressed': String(i === 0), text: ctx.data.docsById.get(task.doc).title,
        onclick: () => { tabs.forEach((tab, j) => tab.setAttribute('aria-pressed', String(i === j))); taskView(ctx, task, host); } }));
      root.append(h('div', { class: 'process-tabs', role: 'group', 'aria-label': 'Documents to process' }, tabs));
    }
    root.append(host);
    taskView(ctx, tasks[0], host);
    return null;
  },
};
