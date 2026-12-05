// Scene 01. Role switch: three people from data/firm.json. These are not logins.
import { h, icon } from '../dom.js';
import { countAllowed } from '../acl.js';
import { setRole, getState } from '../store.js';

function accessLines(data, user) {
  const lines = [];
  (user.groups || []).forEach((id) => lines.push({ ok: true, text: `All ${data.groups.get(id)?.name || id} matters` }));
  (user.matters || []).forEach((id) => {
    const matter = data.matters.get(id);
    lines.push({ ok: true, text: matter ? `${matter.name} (${id}) only` : `${id} only` });
  });
  lines.push({ ok: true, text: 'Firm-wide policies and precedents' });
  lines.push({ ok: Boolean(user.billing), text: user.billing ? 'Billing notes' : 'No billing notes' });
  return lines;
}

export default {
  id: 'signin',
  nav: 'Sign in',
  title: () => 'Choose who you are at Hartwell & Rowe LLP',
  intro: (data) => `The firm holds ${data.docs.length} documents. Each person can open a different share of them, and the assistant answers from that share alone.`,
  render(ctx, root) {
    const { data } = ctx;
    const current = getState().role;
    const cards = data.firm.users.map((user) => {
      const count = countAllowed(user, data.docs);
      return h('li', {},
        h('button', {
          class: 'role-card', type: 'button', 'aria-pressed': String(user.id === current),
          onclick: () => { setRole(user.id); ctx.go('ask'); },
        },
        h('span', { class: 'role-top' },
          h('span', {},
            h('span', { class: 'role-name', text: user.role }),
            h('span', { class: 'role-person', text: `${user.name} · ${user.group_label}` })),
          h('span', { class: 'mono-label', text: user.id === current ? 'Current' : '' })),
        h('span', { class: 'role-count' }, `${count}`,
          h('small', { text: `of ${data.docs.length} documents open to this person` })),
        h('ul', { class: 'role-access' }, accessLines(data, user).map((line) =>
          h('li', { class: line.ok ? 'yes' : 'no' }, icon(line.ok ? 'check' : 'cross'), h('span', { text: line.text })))),
        h('span', { class: 'role-go' }, `Continue as ${user.role}`, icon('arrow'))));
    });
    root.append(
      h('ul', { class: 'roles' }, cards),
      h('p', { class: 'roles-note', text: 'This is a role switch for the demo, so there is no password. Change person at any time from the top bar.' }));
  },
};
