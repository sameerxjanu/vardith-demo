// Scene 01. Role switch: the people in data/<industry>/firm.json. These are not logins.
import { h, icon, classLabel } from '../dom.js';
import { countAllowed, userClasses } from '../acl.js';
import { setRole, getState } from '../store.js';

/** One short line on the edge of this person's access: one matter only, a class they lack, or the classes they hold. */
function limitLine(data, user) {
  if (!(user.groups || []).length && (user.matters || []).length) {
    const matter = data.matters.get(user.matters[0]);
    return `Only ${matter ? matter.name : user.matters[0]}`;
  }
  const classes = [...new Set(data.docs.map((doc) => doc.class).filter(Boolean))];
  const held = userClasses(user);
  const missing = classes.filter((name) => !held.includes(name)).map((name) => classLabel(data, name));
  if (missing.length) return `No ${missing.slice(0, 2).join(' or ')}`;
  return classes.length ? `Includes ${classes.map((name) => classLabel(data, name)).join(' and ')}` : '';
}

export default {
  id: 'signin',
  nav: 'Sign in',
  title: (data) => (data ? `Choose who you are at ${data.org}` : 'Choose who you are'),
  intro: () => 'Each person sees different documents. The assistant answers from theirs alone.',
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
        h('span', { class: 'role-name' }, user.role, icon('arrow')),
        h('span', { class: 'role-person', text: `${user.name}, ${user.group_label}` }),
        h('span', { class: 'role-count' },
          h('b', { text: String(count) }), ` of ${data.docs.length} documents`),
        h('span', { class: 'role-limit', text: limitLine(data, user) })));
    });
    root.append(h('ul', { class: `roles roles-${Math.min(cards.length, 4)}` }, cards));
  },
};
