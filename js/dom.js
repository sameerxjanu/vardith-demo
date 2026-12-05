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

const dateTime = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
const dateOnly = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const timeOnly = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function format(formatter, value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value ?? '') : formatter.format(date);
}
export const fmtDateTime = (value) => format(dateTime, value);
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
