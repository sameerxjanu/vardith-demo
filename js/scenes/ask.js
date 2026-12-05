// Scene 02. Ask: recorded answers stream word by word with numbered citations.
import { h, icon } from '../dom.js';
import { answerFor, blockedCount, tourAsk, usable } from '../data.js';
import { createConsole } from '../console.js';
import { logQuestion, getState } from '../store.js';

const OUTCOME = { answered: 'allowed', refused: 'refused', no_answer: 'no_answer' };
const docsUsed = (citations) => [...new Set((citations || []).map((c) => c.doc))];

function logRecorded(question, user, answer, source) {
  logQuestion({
    role: user.id, text: question.text, qid: question.id, source,
    outcome: OUTCOME[answer.status] || 'allowed',
    docs: docsUsed(answer.citations), blocked: blockedCount(answer),
  });
}

export default {
  id: 'ask',
  nav: 'Ask',
  title: () => 'Ask a question and check every source',
  intro: () => 'Select a number in the answer to open the paragraph it came from.',
  render(ctx, root) {
    const { data } = ctx;
    const user = ctx.user();
    const assistant = createConsole({ data, openDoc: ctx.openDoc });
    const bankButtons = new Map();
    let disposed = false;

    function markCurrent(qid) {
      bankButtons.forEach((button, id) => button.setAttribute('aria-current', String(id === qid)));
    }

    function playBank(question, source) {
      const answer = answerFor(data, question.id, user.id);
      if (!answer) return false;
      markCurrent(question.id);
      logRecorded(question, user, answer, source);
      assistant.playRecorded(question.text, user, answer);
      return true;
    }

    function noMatch(text) {
      markCurrent(null);
      assistant.showNoMatch(text, user);
      logQuestion({ role: user.id, text, qid: null, source: 'typed', outcome: 'none', docs: [], blocked: 0 });
    }

    /** No recorded answer for this person: ask the live backend where it is on, otherwise the standard no-match line. */
    async function playLiveOrNoMatch(text) {
      try {
        const { askLive, liveEnabled, liveRefused } = await import('../live.js');
        if (disposed) return;
        if (!liveEnabled()) { noMatch(text); return; }
        markCurrent(null);
        const result = await assistant.playLive(text, user, (onToken) =>
          askLive({ question: text, role: user.id, session: getState().sessionId, industry: data.industry.id }, { onToken }));
        const refused = liveRefused(result);
        const outcome = refused ? 'refused' : result.status === 'no_answer' ? 'no_answer' : 'allowed';
        logQuestion({ role: user.id, text, qid: null, source: 'live', outcome,
          docs: docsUsed(result.citations), blocked: result.audit?.blocked || 0 });
      } catch (err) {
        if (!disposed) noMatch(text); // backend off, asleep, rate limited or failed: fall back honestly
      }
    }

    async function playTyped(text) {
      let match = null;
      try {
        const { matchQuestion } = await import('../match.js'); // loaded on the first typed question
        match = await matchQuestion(data.questions, text);
      } catch (err) {
        console.warn('Question matching failed', err);
      }
      if (disposed) return;
      if (match && playBank(match, 'typed')) return;
      playLiveOrNoMatch(text);
    }

    // Composer: type a question. The closest prepared one is replayed for this person.
    const input = h('input', { id: 'ask-input', name: 'q', type: 'text', maxlength: '240', enterkeyhint: 'send',
      autocomplete: 'off', placeholder: `Ask as ${user.role}`, 'aria-label': `Type a question, asked as ${user.name}, ${user.role}` });
    const form = h('form', { class: 'composer', id: 'ask-form' },
      input,
      h('button', { class: 'btn btn-primary', type: 'submit' }, 'Ask', icon('arrow')));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      input.value = '';
      playTyped(text);
    });

    // A few prepared questions: three this person gets an answer to, then one they are refused.
    // Questions with a recorded answer come first; the bank's expected outcome fills in for a person not yet recorded.
    const pick = (want, n) => {
      const recorded = data.questions.filter((q) => usable(data, q, user.id, want));
      const expected = data.questions.filter((q) => q.expect?.[user.id] === want && !recorded.includes(q));
      return [...recorded, ...expected].slice(0, n);
    };
    const shown = [...pick('answer', 3), ...pick('refuse', 1)];
    const list = h('ul', { class: 'bank-list' }, shown.map((question) => {
      const button = h('button', { class: 'bank-q', type: 'button', onclick: () => {
        if (!playBank(question, 'picked')) playLiveOrNoMatch(question.text);
      } },
        h('span', { text: question.text }), icon('arrow'));
      bankButtons.set(question.id, button);
      return h('li', {}, button);
    }));

    root.append(h('div', { class: 'ask-layout' },
      assistant.el,
      form,
      h('section', { class: 'bank', 'aria-labelledby': 'bank-head' },
        h('h2', { class: 'bank-head', id: 'bank-head', text: 'Or try one of these' }),
        list)));

    const first = tourAsk(data, user.id);
    if (first) playBank(first, 'tour');

    return {
      ask: playTyped,
      dispose() { disposed = true; assistant.stop(); },
    };
  },
};
