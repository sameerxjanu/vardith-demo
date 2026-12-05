// Replays an answer word by word, with [n] markers turned into citation buttons.
import { h, prefersReducedMotion } from './dom.js';

const WORD_MS = 42;
const CITE = /\[(\d+)\]/;

function tokenise(text) {
  return String(text).split(/(\[\d+\]|\s+)/).filter((part) => part !== '');
}

function renderToken(token, onCite, citable) {
  const match = token.match(CITE);
  if (match && citable.has(Number(match[1]))) {
    const n = Number(match[1]);
    return h('button', { class: 'cite w', type: 'button', 'aria-label': `Open source ${n}`, onclick: () => onCite(n) }, String(n));
  }
  if (/^\s+$/.test(token)) return document.createTextNode(' ');
  return h('span', { class: 'w', text: token });
}

/**
 * Number citations from [1] in the order they first appear in the answer.
 * Each citation keeps the run's own number as `recorded`.
 * @returns {{text: string, citations: Array}}
 */
export function renumber(text, citations = []) {
  const known = new Set(citations.map((c) => Number(c.n)));
  const shown = new Map();
  const place = (n) => { if (!shown.has(n)) shown.set(n, shown.size + 1); return shown.get(n); };
  const out = String(text).replace(/\[(\d+)\]/g, (marker, digits) => (known.has(Number(digits)) ? `[${place(Number(digits))}]` : marker));
  citations.forEach((c) => place(Number(c.n))); // sources the text never marks keep their place after the rest
  const renumbered = citations.map((c) => ({ ...c, n: shown.get(Number(c.n)), recorded: c.n })).sort((a, b) => a.n - b.n);
  return { text: out, citations: renumbered };
}

/**
 * @returns controller { pause, resume, finish, cancel, done: Promise, paused }
 * The target gets aria-busy while words arrive, so a screen reader reads the answer once, when it is complete.
 */
export function streamInto(target, text, { citations = [], onCite = () => {}, onState = () => {} } = {}) {
  const citable = new Set(citations.map((c) => Number(c.n)));
  const tokens = tokenise(text);
  let index = 0;
  let timer = null;
  let paused = false;
  let cancelled = false;
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });

  target.replaceChildren();
  target.setAttribute('aria-busy', 'true');

  function end() {
    clearTimeout(timer);
    target.setAttribute('aria-busy', 'false');
    onState('done');
    resolveDone();
  }
  function step() {
    if (cancelled) return;
    if (index >= tokens.length) { end(); return; }
    const token = tokens[index++];
    target.append(renderToken(token, onCite, citable));
    if (/^\s+$/.test(token)) { step(); return; }
    timer = setTimeout(step, WORD_MS);
  }
  function finish() {
    if (cancelled) return;
    clearTimeout(timer);
    while (index < tokens.length) target.append(renderToken(tokens[index++], onCite, citable));
    paused = false;
    end();
  }

  const controller = {
    done,
    get paused() { return paused; },
    get finished() { return index >= tokens.length; },
    pause() { if (!paused && index < tokens.length) { paused = true; clearTimeout(timer); onState('paused'); } },
    resume() { if (paused) { paused = false; onState('playing'); step(); } },
    finish,
    cancel() { cancelled = true; clearTimeout(timer); target.setAttribute('aria-busy', 'false'); resolveDone(); },
  };

  if (prefersReducedMotion()) finish();
  else { onState('playing'); step(); }
  return controller;
}

/** Append live tokens as they arrive from the backend (same markup as a replay). */
export function liveWriter(target, onCite) {
  let buffer = '';
  let raw = '';
  target.replaceChildren();
  target.setAttribute('aria-busy', 'true');
  const all = { has: () => true };
  function flush(final) {
    const parts = tokenise(buffer);
    const keep = final ? '' : (parts.pop() || '');
    parts.forEach((part) => target.append(renderToken(part, onCite, all)));
    buffer = keep;
  }
  return {
    write(chunk) { raw += chunk; buffer += chunk; flush(false); },
    end() { flush(true); target.setAttribute('aria-busy', 'false'); },
    text: () => raw,
  };
}

/** Render a complete answer at once, with citation buttons for the given citations. */
export function renderFull(target, text, citations, onCite) {
  const citable = new Set((citations || []).map((c) => Number(c.n)));
  target.replaceChildren(...tokenise(text).map((token) => renderToken(token, onCite, citable)));
  target.querySelectorAll('.w').forEach((node) => node.classList.remove('w'));
  target.setAttribute('aria-busy', 'false');
}
