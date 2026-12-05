// Small DOM helpers. Text is always set as text nodes, never parsed as HTML.
const SVG_NS = 'http://www.w3.org/2000/svg';

function build(node, attrs, children) {
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.setAttribute('class', value);
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

export const h = (tag, attrs, ...children) => build(document.createElement(tag), attrs, children);
export const s = (tag, attrs, ...children) => build(document.createElementNS(SVG_NS, tag), attrs, children);

const ICONS = {
  check: 'M4 12.5l5 5L20 6.5',
  cross: 'M6 6l12 12M18 6L6 18',
  flag: 'M6 21V4h11l-2 4 2 4H6',
  arrow: 'M4 12h15M13 6l6 6-6 6',
  open: 'M8 5h11v11M19 5L6 18',
  pause: 'M8 5v14M16 5v14',
  play: 'M8 5l11 7-11 7z',
};

export function icon(name) {
  return s('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, s('path', { d: ICONS[name] }));
}

const STATUS = {
  allowed: { cls: 'status-ok', icon: 'check', word: 'Allowed' },
  refused: { cls: 'status-deny', icon: 'cross', word: 'Refused' },
  none: { cls: 'status-flag', icon: 'flag', word: 'No prepared answer' },
  no_answer: { cls: 'status-flag', icon: 'flag', word: 'No answer' },
  approved: { cls: 'status-ok', icon: 'check', word: 'Approved' },
  waiting: { cls: 'status-flag', icon: 'flag', word: 'Awaiting review' },
  confirmed: { cls: 'status-ok', icon: 'check', word: 'Confirmed' },
  edited: { cls: 'status-ok', icon: 'check', word: 'Edited and confirmed' },
  pass: { cls: 'status-ok', icon: 'check', word: 'Pass' },
  fail: { cls: 'status-deny', icon: 'cross', word: 'Fail' },
  denied: { cls: 'status-deny', icon: 'cross', word: 'Denied' },
  open: { cls: 'status-flag', icon: 'flag', word: 'Not blocked' },
};

/** Status chip: a word plus an icon, never colour alone. */
export function status(kind, word) {
  const def = STATUS[kind];
  return h('span', { class: `status ${def.cls}` }, icon(def.icon), word || def.word);
}

export function synthetic() {
  return h('span', { class: 'synthetic', text: 'Synthetic demo data' });
}

export function crosses() {
  return ['tl', 'tr', 'bl', 'br'].map((pos) => h('span', { class: `cross cross-${pos}`, 'aria-hidden': 'true' }));
}

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Times are shown in UK time (Europe/London), never the viewer's own zone.
const TZ = 'Europe/London';
const dateTime = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const dateOnly = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const timeOnly = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit' });

function format(formatter, value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value ?? '') : formatter.format(date);
}
export const fmtDateTime = (value) => `${format(dateTime, value)} UK time`;
export const fmtDate = (value) => format(dateOnly, value);
export const fmtTime = (value) => format(timeOnly, value);

export const TYPE_LABELS = {
  contract: 'Contract', 'matter-note': 'Matter note', email: 'Email', policy: 'Policy', 'billing-note': 'Billing note',
  'court-bundle-index': 'Court bundle index', memo: 'Memo', precedent: 'Precedent', checklist: 'Checklist',
};

/** Where "Book a call" goes: the booking page when one is set, otherwise an email. */
export function bookHref() {
  const config = window.VARDITH_CONFIG || {};
  if (config.BOOKING_URL) return config.BOOKING_URL;
  return `mailto:${config.CONTACT_EMAIL || ''}?subject=${encodeURIComponent('Vardith demo: book a call')}`;
}

/** Plain-English name of a document class, from firm.json `class_labels`. */
export const classLabel = (data, name) => data.firm.class_labels?.[name] || `${String(name).replace(/[-_]/g, ' ')} documents`;
export const capital = (text) => String(text).replace(/^./, (c) => c.toUpperCase());
const TITLES = /^(dr|mr|mrs|ms|miss|mx|prof|professor|sir|dame)\.?$/i;
/** Two initials for an avatar, skipping titles such as Dr. */
export const initials = (name) => String(name).split(/\s+/).filter((part) => part && !TITLES.test(part)).map((part) => part[0]).slice(0, 2).join('').toUpperCase();
/** "the Partner" or "the Investment Director and the Compliance Officer". */
export function listOf(items) {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export const article = (word) => (/^[aeiou]/i.test(word) ? 'an' : 'a');
export const lower = (word) => String(word || '').toLowerCase();
export const typeLabel = (type) => TYPE_LABELS[type] || String(type || '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
/** The Perimeter label from DESIGN.md. A law firm keeps the original wording. */
export const boundaryLabel = (data) => (data.industry.id === 'law' ? 'Firm boundary · your tenant' : 'Your boundary · your tenant');
/** Keeps ?industry= (and ?live=) on in-app links. */
export function withIndustry(path, id) {
  const params = new URLSearchParams(window.location.search);
  params.set('industry', id);
  return `${path}?${params.toString()}`;
}

const flat = (value, joiner) => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.filter((part) => typeof part === 'string').join(joiner);
  return Object.values(value).filter((part) => typeof part === 'string' || typeof part === 'number').join(joiner);
};
/** Organisation details from firm.json. `profile`, `address` and `monogram` may sit at the top level or under `firm`. */
export function orgDetails(data) {
  const firm = data.firm;
  const pick = (key) => firm[key] ?? firm.firm?.[key];
  const initials = data.org.split(/[^A-Za-z]+/).filter((word) => /^[A-Z]/.test(word)).map((word) => word[0]).slice(0, 2).join('');
  return { profile: flat(pick('profile'), ' '), address: flat(pick('address'), ', '), monogram: String(flat(pick('monogram'), '') || initials).slice(0, 3) };
}
/** Monogram mark drawn in the Vardith line style: a hairline square with crosshair corners. Not a real brand. */
export function monogram(data) {
  const letters = orgDetails(data).monogram;
  return s('svg', { class: 'monogram', viewBox: '0 0 40 40', role: 'img', 'aria-label': `${data.org} monogram` },
    s('rect', { x: 4.5, y: 4.5, width: 31, height: 31 }),
    s('path', { d: 'M1 4.5h7M4.5 1v7M32 35.5h7M35.5 32v7' }),
    s('text', { x: 20, y: 25, 'text-anchor': 'middle', textLength: letters.length > 2 ? 24 : null, lengthAdjust: 'spacingAndGlyphs' }, letters));
}

/** File line for a document header: the realistic filename and version from the front matter. */
export function fileLine(doc) {
  if (!doc.filename && !doc.version) return null;
  return h('p', { class: 'viewer-file' },
    doc.filename && h('span', { text: doc.filename }),
    doc.version && h('span', { class: 'muted', text: /^v/i.test(String(doc.version)) ? String(doc.version) : `Version ${doc.version}` }));
}
