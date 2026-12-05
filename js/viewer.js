// Document viewer: opens a document as an Exhibit sheet at the cited paragraph.
// A reader without access sees redaction bars, the same rule the assistant follows.
import { h, status, fmtDate, typeLabel, paraText } from './dom.js';
import { allowed } from './acl.js';

const REFUSAL = "You don't have access to this document.";
let dialog = null;
let body = null;
let opener = null;

function setup() {
  dialog = document.getElementById('viewer');
  body = document.getElementById('viewer-body');
  document.getElementById('viewer-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { if (opener && opener.isConnected) opener.focus(); });
}

function docHeader(data, doc) {
  const matter = doc.matter ? data.matters.get(doc.matter) : null;
  const group = data.groups.get(doc.group);
  return [
    h('p', { class: 'viewer-kind', text: [typeLabel(doc.type), matter?.name || group?.name].filter(Boolean).join(' · ') }),
    h('h2', { class: 'viewer-title', id: 'viewer-title', tabindex: '-1', text: doc.title }),
    h('p', { class: 'viewer-facts', text: [doc.author, doc.date && fmtDate(doc.date)].filter(Boolean).join(' · ') }),
  ];
}

function deniedBody(user) {
  const bars = Array.from({ length: 9 }, () => h('span', { class: 'redact', 'aria-hidden': 'true' }));
  return h('div', { class: 'viewer-denied' },
    status('refused'),
    h('p', { class: 'verdict-line', text: REFUSAL }),
    h('p', { class: 'muted', text: `${user.name}, ${user.role}, is not cleared for this document, so its text stays hidden.` }),
    h('div', {}, bars));
}

function parasBody(doc, paraId) {
  return h('div', { class: 'viewer-paras' }, doc.paragraphs.map((para) => {
    const cited = para.id === paraId;
    return h('div', { class: `viewer-para${cited ? ' is-cited' : ''}`, id: `para-${para.id}` },
      h('span', { class: 'pn', text: `¶ ${para.id.replace(/^p/, '')}` }),
      cited && h('span', { class: 'cited-tag', text: 'Cited paragraph' }),
      h('p', { text: paraText(para.text, doc) }));
  }));
}

export function openDoc(data, user, docId, paraId) {
  if (!dialog) setup();
  const doc = data.docsById.get(docId);
  if (!doc) return;
  opener = document.activeElement;
  const canRead = allowed(user, doc);
  body.replaceChildren(...docHeader(data, doc).filter(Boolean), canRead ? parasBody(doc, paraId) : deniedBody(user));
  if (!dialog.open) dialog.showModal();
  body.scrollTop = 0;
  const target = canRead && paraId ? body.querySelector(`#para-${CSS.escape(paraId)}`) : null;
  if (target) target.scrollIntoView({ block: 'center' });
  body.querySelector('#viewer-title').focus({ preventScroll: true });
}

