// Scene 03. Permission test: one person asks for something outside their access and is refused.
import { h, status, crosses, prefersReducedMotion, article, lower, capital, classLabel, listOf, boundaryLabel } from '../dom.js';
import { answerFor, blockedCount, blockedDocIds, tourPermission } from '../data.js';
import { userClasses } from '../acl.js';
import { createConsole } from '../console.js';
import { logQuestion } from '../store.js';

const plural = (n, one, many) => (n === 1 ? one : many);
const firstName = (user) => user.name.split(/\s+/)[0];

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
  nav: 'Permission test',
  title: (data) => {
    const test = data && tourPermission(data);
    if (!test) return 'Someone asks for a document outside their access';
    const role = lower(test.refused.role);
    const restricted = testClass(data, test);
    if (restricted) return `${capital(article(role))} ${role} asks for ${restricted.label} outside their access`;
    const thing = testMatter(data, test) ? `${article(data.labels.matter)} ${lower(data.labels.matter)}` : 'documents';
    return `${capital(article(role))} ${role} asks about ${thing} outside their access`;
  },
  intro: (data) => {
    const test = tourPermission(data);
    if (!test) return 'Access is checked before any document reaches the model.';
    const { refused } = test;
    const who = `${refused.name} is ${article(refused.role)} ${refused.role}, ${refused.group_label}.`;
    const restricted = testClass(data, test);
    const matter = restricted ? null : testMatter(data, test);
    const rule = restricted && restricted.holders.length
      ? ` ${capital(restricted.label)} ${/s$/.test(restricted.label) ? 'are' : 'is'} open only to ${listOf(restricted.holders)}.` : '';
    const where = rule || (matter ? ` ${matter.name} belongs to ${data.groups.get(matter.group)?.name || matter.group}.` : '');
    return `${who}${where} Access is checked before any document reaches the model.`;
  },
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
    const blockedDocs = blockedDocIds(refusal);

    logQuestion({ role: refused.id, text: question.text, qid: question.id, source: 'tour', outcome: 'refused', docs: [], blocked });

    const line = h('p', { class: `verdict-line${prefersReducedMotion() ? '' : ' is-in'}`, role: 'status', text: refusal.text });
    const verdict = h('section', { class: 'verdict perimeter', 'aria-label': 'Permission test result' },
      crosses(),
      h('span', { class: 'perimeter-label', text: boundaryLabel(data) }),
      h('div', { class: 'verdict-who' },
        h('span', { class: 'mono-label mono-square', text: `${refused.name}, ${refused.role}, asked` })),
      h('p', { class: 'verdict-q', text: question.text }),
      line,
      h('div', { class: 'verdict-facts' },
        h('div', { class: 'fact' },
          h('span', { class: 'big', text: String(blocked) }),
          h('span', { class: 'what', text: `matching ${plural(blocked, 'document', 'documents')} blocked by access rules` }),
          blockedDocs.length > 0 && h('div', { class: 'blocked-docs', 'aria-hidden': 'true' }, blockedDocs.slice(0, 4).map(() => h('span', { class: 'redact' })))),
        h('div', { class: 'fact' },
          h('span', { class: 'big', text: '0' }),
          h('span', { class: 'what', text: `words from those documents shown to ${firstName(refused)}` })),
        h('div', {}, status('refused'))));

    const assistant = createConsole({ data, openDoc: (doc, para) => ctx.openDocAs(granted, doc, para) });
    const again = h('button', { class: 'btn btn-primary', type: 'button', text: `Ask it as ${granted.name}, ${granted.role}` });
    const compare = h('section', { class: 'compare', 'aria-label': 'Same question, different person' },
      h('span', { class: 'mono-label mono-square', text: 'Same question, different person' }),
      h('h2', { text: `${granted.name} is ${article(granted.role)} ${granted.role}, ${granted.group_label}. The same words get a full answer.` }),
      h('div', {}, again));
    again.addEventListener('click', () => {
      logQuestion({ role: granted.id, text: question.text, qid: question.id, source: 'tour',
        outcome: 'allowed', docs: [...new Set((answer.citations || []).map((c) => c.doc))], blocked: blockedCount(answer) });
      compare.replaceChildren(h('span', { class: 'mono-label mono-square', text: 'Same question, different person' }), assistant.el);
      assistant.playRecorded(question.text, granted, answer);
      assistant.el.setAttribute('tabindex', '-1');
      assistant.el.focus({ preventScroll: true });
    });

    root.append(h('div', { class: 'perm' }, verdict, compare));
    return { dispose: () => assistant.stop() };
  },
};
