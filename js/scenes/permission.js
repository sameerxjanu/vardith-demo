// Scene 03. Permission test: the Trainee asks about a Corporate deal and is refused.
import { h, status, synthetic, crosses, prefersReducedMotion } from '../dom.js';
import { answerFor, tourQuestions } from '../data.js';
import { allowed } from '../acl.js';
import { createConsole } from '../console.js';
import { logQuestion } from '../store.js';

const plural = (n, one, many) => (n === 1 ? one : many);

export default {
  id: 'permission',
  nav: 'Permission test',
  title: () => 'A trainee asks about a deal outside their access',
  intro: (data) => {
    const trainee = data.users.get('trainee');
    const question = tourQuestions(data, 'partner').permission;
    const matter = question && data.matters.get(data.docsById.get(question.gold_docs?.[0])?.matter);
    return matter
      ? `${trainee.name} sits in the ${trainee.group_label}. ${matter.name} belongs to ${data.groups.get(matter.group)?.name}. Access is checked before any document reaches the model.`
      : `${trainee.name} sits in the ${trainee.group_label}. Access is checked before any document reaches the model.`;
  },
  render(ctx, root) {
    const { data } = ctx;
    const trainee = data.users.get('trainee');
    const partner = data.users.get('partner');
    const question = tourQuestions(data, 'partner').permission;
    if (!question) {
      root.append(h('p', { class: 'load-error', text: 'The recorded run holds no permission-test question.' }));
      return null;
    }
    const refusal = answerFor(data, question.id, 'trainee');
    const granted = answerFor(data, question.id, 'partner');
    const blockedDocs = [...new Set((refusal.retrieval || []).filter((hit) => hit.allowed === false).map((hit) => hit.doc))]
      .map((id) => data.docsById.get(id)).filter((doc) => doc && !allowed(trainee, doc));
    const blocked = refusal.blocked ?? blockedDocs.length;

    logQuestion({ role: 'trainee', text: question.text, qid: question.id, source: 'tour', outcome: 'refused', docs: [], blocked });

    const line = h('p', { class: `verdict-line${prefersReducedMotion() ? '' : ' is-in'}`, role: 'status', text: refusal.text });
    const verdict = h('section', { class: 'verdict perimeter', 'aria-label': 'Permission test result' },
      crosses(),
      h('span', { class: 'perimeter-label', text: 'Firm boundary · your tenant' }),
      h('div', { class: 'verdict-who' },
        h('span', { class: 'mono-label mono-square', text: `${trainee.name}, ${trainee.role}, asked` }), synthetic()),
      h('p', { class: 'verdict-q', text: question.text }),
      line,
      h('div', { class: 'verdict-facts' },
        h('div', { class: 'fact' },
          h('span', { class: 'big', text: String(blocked) }),
          h('span', { class: 'what', text: `matching ${plural(blocked, 'document', 'documents')} blocked by access rules` }),
          blockedDocs.length > 0 && h('div', { class: 'blocked-docs', 'aria-hidden': 'true' }, blockedDocs.slice(0, 4).map(() => h('span', { class: 'redact' })))),
        h('div', { class: 'fact' },
          h('span', { class: 'big', text: '0' }),
          h('span', { class: 'what', text: 'words from those documents shown to the trainee' })),
        h('div', {}, status('refused'))));

    const assistant = createConsole({ data, openDoc: (doc, para) => ctx.openDocAs(partner, doc, para), firmName: data.firm.firm.name });
    const again = h('button', { class: 'btn btn-primary', type: 'button', text: `Ask it as ${partner.name}, ${partner.role}` });
    const compare = h('section', { class: 'compare', 'aria-label': 'Same question, different person' },
      h('span', { class: 'mono-label mono-square', text: 'Same question, different person' }),
      h('h2', { text: `${partner.name} is a ${partner.role} in ${partner.group_label}. The same words get a full answer.` }),
      h('div', {}, again));
    again.addEventListener('click', () => {
      logQuestion({ role: 'partner', text: question.text, qid: question.id, source: 'tour',
        outcome: 'allowed', docs: [...new Set((granted.citations || []).map((c) => c.doc))], blocked: granted.blocked || 0 });
      compare.replaceChildren(h('span', { class: 'mono-label mono-square', text: 'Same question, different person' }), assistant.el);
      assistant.playRecorded(question.text, partner, granted);
      assistant.el.setAttribute('tabindex', '-1');
      assistant.el.focus({ preventScroll: true });
    });

    root.append(h('div', { class: 'perm' }, verdict, compare));
    return { dispose: () => assistant.stop() };
  },
};
