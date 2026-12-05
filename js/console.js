// The assistant console: question, streamed answer with citation chips, sources and a Pause control.
import { h, icon, status, bookHref } from './dom.js';
import { streamInto, liveWriter, renderFull, renumber } from './stream.js';
import { blockedCount } from './data.js';

/** A live reply is a refusal when its audit result (or status) says so. Same rule as live.js. */
const liveRefused = (result) => result?.audit?.result === 'refused' || result?.status === 'refused';

export const NO_MATCH = 'This demo answers prepared questions. Book a call to try it on your own documents.';
/** Law keeps the original wording; other industries are not firms. */
const liveNote = (data) => (data.industry.id === 'law'
  ? 'Live demo runs on Cloudflare. In your firm it runs inside your own systems.'
  : 'Live demo runs on Cloudflare. In your organisation it runs inside your own systems.');

export function createConsole({ data, openDoc }) {
  let active = null; // current stream controller
  const body = h('div', { class: 'console-body' }, h('p', { class: 'console-empty', text: 'Choose a question below, or type your own.' }));
  const el = h('section', { class: 'console', 'aria-label': 'Assistant' }, body);

  function stop() {
    if (active) active.cancel();
    active = null;
  }

  function frame(text, kind) {
    stop();
    const answer = h('div', { class: 'answer', 'aria-live': 'polite', 'aria-atomic': 'true' });
    const tools = h('div', { class: 'answer-tools' });
    const after = h('div', { class: 'console-after' });
    body.replaceChildren(...[
      h('p', { class: 'q-text', text }),
      kind === 'live' && h('p', { class: 'live-note', text: liveNote(data) }),
      answer, tools, after].filter(Boolean));
    return { answer, tools, after };
  }

  function sourcesList(citations) {
    const known = citations.filter((c) => data.docsById.has(c.doc));
    if (!known.length) return null;
    return h('div', { class: 'sources' },
      h('h3', { class: 'sources-head', text: known.length === 1 ? 'Source' : 'Sources' }),
      h('ul', {}, known.map((c) => {
        const doc = data.docsById.get(c.doc);
        return h('li', {}, h('button', { class: 'source', type: 'button', onclick: () => openDoc(c.doc, c.para) },
          h('span', { class: 'n', text: String(c.n) }),
          h('span', { class: 't', text: doc.title }),
          h('span', { class: 'm', text: `Paragraph ${String(c.para).replace(/^p/, '')}` }),
          icon('open')));
      })));
  }

  function refusedView(parts, text, blocked) {
    parts.answer.classList.add('is-refused');
    parts.answer.textContent = text;
    parts.after.replaceChildren(h('p', { class: 'refused-note', text: blocked
      ? `${blocked} matching ${blocked === 1 ? 'document was' : 'documents were'} held back by the access rules.`
      : 'No document this person may open answers it.' }));
  }

  /** Replay a recorded answer from data/answers.json. */
  function playRecorded(text, user, answer) {
    const parts = frame(text, 'recorded');
    if (answer.status === 'refused') {
      refusedView(parts, answer.text, blockedCount(answer));
      return Promise.resolve();
    }
    const { text: shownText, citations } = renumber(answer.text, answer.citations || []);
    const openCite = (n) => { const c = citations.find((x) => Number(x.n) === n); if (c) openDoc(c.doc, c.para); };
    const pauseBtn = h('button', { class: 'btn btn-sm btn-quiet', type: 'button', 'aria-pressed': 'false' }, icon('pause'), h('span', { text: 'Pause' }));
    const fullBtn = h('button', { class: 'btn btn-sm btn-quiet', type: 'button', text: 'Show full answer' });
    parts.tools.append(pauseBtn, fullBtn);
    // Sources are on screen from the start, so the page does not jump when the answer finishes.
    parts.after.replaceChildren(...[
      answer.status === 'no_answer' && status('no_answer', 'No answer found'),
      sourcesList(citations)].filter(Boolean));
    const controller = streamInto(parts.answer, shownText, {
      citations, onCite: openCite,
      onState(state) {
        const paused = state === 'paused';
        pauseBtn.replaceChildren(icon(paused ? 'play' : 'pause'), h('span', { text: paused ? 'Resume' : 'Pause' }));
        pauseBtn.setAttribute('aria-pressed', String(paused));
        if (state === 'done') parts.tools.replaceChildren();
      },
    });
    pauseBtn.addEventListener('click', () => (controller.paused ? controller.resume() : controller.pause()));
    fullBtn.addEventListener('click', () => controller.finish());
    active = controller;
    return controller.done;
  }

  /** Stream a live answer. `run(onToken)` resolves with {citations, audit} or rejects. */
  async function playLive(text, user, run) {
    const parts = frame(text, 'live');
    let cancelled = false;
    active = { cancel() { cancelled = true; } };
    let citations = [];
    const openCite = (n) => { const c = citations.find((x) => Number(x.n) === n); if (c) openDoc(c.doc, c.para); };
    const writer = liveWriter(parts.answer, openCite);
    const result = await run((chunk) => { if (!cancelled) writer.write(chunk); });
    if (cancelled) return result;
    writer.end();
    // The `done` event carries the final text (a refusal has no token events). Citations are numbered from [1] as they appear.
    const final = renumber(result.text || writer.text(), result.citations || []);
    citations = final.citations;
    renderFull(parts.answer, final.text, citations, openCite);
    if (liveRefused(result)) refusedView(parts, result.text || writer.text(), result.audit?.blocked || 0);
    else {
      parts.after.replaceChildren(...[
        result.status === 'no_answer' && status('no_answer', 'No answer found'),
        sourcesList(citations)].filter(Boolean));
    }
    return result;
  }

  function showNoMatch(text) {
    const parts = frame(text, 'demo');
    parts.answer.classList.add('is-nomatch');
    const [before, afterText] = NO_MATCH.split('Book a call');
    parts.answer.replaceChildren(before, h('a', { class: 'text-link', href: bookHref(), text: 'Book a call' }), afterText);
  }

  return { el, playRecorded, playLive, showNoMatch, stop };
}
