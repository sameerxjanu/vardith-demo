// Document viewer: opens a document as an Exhibit sheet at the cited paragraph.
// A reader without access sees redaction bars, the same rule the assistant follows.
import { h, status, fmtDate, typeLabel, fileLine } from './dom.js';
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
  const label = ['Exhibit', typeLabel(doc.type), doc.matter || group?.name || doc.group].join(' · ');
  return [
    h('p', { class: 'mono-label mono-square', text: label }),
    h('h2', { class: 'viewer-title', id: 'viewer-title', tabindex: '-1', text: doc.title }),
    fileLine(doc),
    h('div', { class: 'viewer-facts mono muted' },
      matter && h('span', { text: matter.name }),
      group && h('span', { text: group.name }),
      doc.author && h('span', { text: doc.author }),
      doc.date && h('span', { text: fmtDate(doc.date) }),
      h('span', { text: doc.id })),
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
      cited && h('span', { class: 'mono-label cited-tag', text: 'Cited paragraph' }),
      h('p', { text: para.text }));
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

