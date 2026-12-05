// Scene 01. Role switch: the people in data/<industry>/firm.json. These are not logins.
import { h, icon, lower, monogram, orgDetails } from '../dom.js';
import { countAllowed, userClasses } from '../acl.js';
import { setRole, getState } from '../store.js';

const title = (word) => String(word).replace(/^./, (c) => c.toUpperCase());

function accessLines(data, user) {
  const lines = [];
  (user.groups || []).forEach((id) => lines.push({ ok: true, text: `Everything in ${data.groups.get(id)?.name || id}` }));
  (user.matters || []).forEach((id) => {
    const matter = data.matters.get(id);
    lines.push({ ok: true, text: matter ? `${matter.name} (${id}) only` : `${id} only` });
  });
  lines.push({ ok: true, text: `${data.groups.get('firm')?.name || 'Organisation-wide'} documents` });
  const classes = [...new Set(data.docs.map((doc) => doc.class).filter(Boolean))];
  classes.forEach((name) => {
    const ok = userClasses(user).includes(name);
    lines.push({ ok, text: ok ? `${title(name)} documents` : `No ${lower(name)} documents` });
  });
  return lines;
}

export default {
  id: 'signin',
  nav: 'Sign in',
  title: (data) => (data ? `Choose who you are at ${data.org}` : 'Choose who you are'),
  intro: (data) => `${data.org} holds ${data.docs.length} documents. Each person can open a different share of them, and the assistant answers from that share alone.`,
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
    const org = orgDetails(data);
    root.append(
      (org.profile || org.address) && h('div', { class: 'org-card' }, monogram(data),
        h('div', {}, org.profile && h('p', { text: org.profile }), org.address && h('p', { class: 'mono muted', text: org.address }))),
      h('ul', { class: `roles roles-${Math.min(cards.length, 4)}` }, cards),
      h('p', { class: 'roles-note', text: 'This is a role switch for the demo, so there is no password. Change person at any time from the top bar.' }));
  },
};
