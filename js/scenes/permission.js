// Scene 03. Permission test: one person asks for something outside their access and is refused.
import { h, article, lower, capital, classLabel } from '../dom.js';
import { answerFor, blockedCount, tourPermission } from '../data.js';
import { userClasses } from '../acl.js';
import { createConsole } from '../console.js';
import { logQuestion } from '../store.js';

const goldDoc = (data, test) => data.docsById.get(test.question.gold_docs?.[0]);

function testMatter(data, test) {
  const doc = goldDoc(data, test);
  return doc?.matter ? data.matters.get(doc.matter) : null;
}

/** The document class behind the refusal, when the person lacks that class (HR documents, billing notes ...). */
function testClass(data, test) {
  const name = goldDoc(data, test)?.class;
  if (!name || userClasses(test.refused).includes(name)) return null;
  const holders = data.firm.users.filter((user) => userClasses(user).includes(name)).map((user) => `the ${user.role}`);
  return { label: classLabel(data, name), holders };
}

export default {
  id: 'permission',
  nav: 'Access check',
  title: (data) => {
    const test = data && tourPermission(data);
    if (!test) return 'Someone asks for a document outside their access';
    const role = lower(test.refused.role);
    const restricted = testClass(data, test);
    if (restricted) return `${capital(article(role))} ${role} asks for ${restricted.label} outside their access`;
    const thing = testMatter(data, test) ? `${article(data.labels.matter)} ${lower(data.labels.matter)}` : 'documents';
    return `${capital(article(role))} ${role} asks about ${thing} outside their access`;
  },
  intro: () => 'Access is checked before any document reaches the model.',
  render(ctx, root) {
    const { data } = ctx;
    const test = tourPermission(data);
    if (!test) {
      root.append(h('p', { class: 'load-error', text: 'The recorded run holds no permission-test question.' }));
      return null;
    }
    const { question, refused, granted } = test;
    const refusal = answerFor(data, question.id, refused.id);
    const answer = answerFor(data, question.id, granted.id);
    const blocked = blockedCount(refusal);

    logQuestion({ role: refused.id, text: question.text, qid: question.id, source: 'tour', outcome: 'refused', docs: [], blocked });

    const verdict = h('section', { class: 'verdict', 'aria-label': 'Access check result' },
      h('p', { class: 'verdict-who', text: `${refused.name}, ${refused.role}, asks` }),
      h('p', { class: 'verdict-q', text: question.text }),
      h('p', { class: 'verdict-line', role: 'status', text: refusal.text }),
      h('p', { class: 'verdict-note', text: blocked
        ? `${blocked} matching ${blocked === 1 ? 'document was' : 'documents were'} held back. Not a word from ${blocked === 1 ? 'it' : 'them'} reached the answer.`
        : 'No document this person may open answers it.' }));

    const assistant = createConsole({ data, openDoc: (doc, para) => ctx.openDocAs(granted, doc, para) });
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, `Ask it as ${granted.name}, ${granted.role}`);
    const compare = h('section', { class: 'compare', 'aria-label': 'Same question, different person' },
      h('p', { class: 'compare-lead', text: `${granted.name} is cleared for these documents.` }),
      h('div', {}, again));
    again.addEventListener('click', () => {
      logQuestion({ role: granted.id, text: question.text, qid: question.id, source: 'tour',
        outcome: 'allowed', docs: [...new Set((answer.citations || []).map((c) => c.doc))], blocked: blockedCount(answer) });
      compare.replaceChildren(h('p', { class: 'compare-lead', text: `The same question from ${granted.name}, ${granted.role}` }), assistant.el);
      compare.classList.add('is-open');
      assistant.playRecorded(question.text, granted, answer);
      assistant.el.setAttribute('tabindex', '-1');
      assistant.el.focus({ preventScroll: true });
    });

    root.append(h('div', { class: 'perm' }, verdict, compare));
    return { dispose: () => assistant.stop() };
  },
};
