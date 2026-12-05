// Scene 01. Role switch: the people in data/<industry>/firm.json, in the order listed there. These are not logins.
import { h, icon, classLabel, lower } from '../dom.js';
import { allowed, userClasses } from '../acl.js';
import { setRole, getState } from '../store.js';

const plural = (word) => (/[^aeiou]y$/i.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`);
const unique = (items) => [...new Set(items)];
/** Mid-sentence case for plain names ("Clinical protocols" -> "clinical protocols"); proper names ("Project Larch") stay. */
const midSentence = (name) => (/^[A-Z][a-z]+( [a-z][a-z-]*)+$/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);

/** What the access rules keep from this person that a document class explains: "billing notes", "board papers". */
function missingClasses(data, user, blocked) {
  const held = userClasses(user);
  return unique(blocked.map((doc) => doc.class).filter((name) => name && !held.includes(name)));
}

/** Blocked documents no missing class explains, named by matter (one matter) or by group ("Litigation files"). */
function scopeItems(data, user, rest) {
  if (!rest.length) return [];
  if (!(user.groups || []).length && (user.matters || []).length) return [`other ${plural(lower(data.labels.matter))}`];
  const groupIds = [...data.groups.keys()].filter((id) => rest.some((doc) => doc.group === id));
  return groupIds.map((id) => {
    const docs = rest.filter((doc) => doc.group === id);
    const matters = unique(docs.map((doc) => doc.matter));
    if (matters.length === 1 && matters[0] && data.matters.has(matters[0])) return midSentence(data.matters.get(matters[0]).name);
    return `${midSentence(data.groups.get(id)?.name || id)} files`;
  });
}

/** One short line on what this person cannot open, from firm.json and the documents. Null for full access. */
export function cannotLine(data, user) {
  const blocked = data.docs.filter((doc) => !allowed(user, doc));
  if (!blocked.length) return null;
  const classes = missingClasses(data, user, blocked);
  const rest = blocked.filter((doc) => !classes.includes(doc.class));
  const scope = scopeItems(data, user, rest);
  const labels = classes.map((name) => classLabel(data, name));
  const matterOnly = !(user.groups || []).length;
  const items = (matterOnly ? [...scope, ...labels] : [...labels, ...scope]).slice(0, 2);
  const [a, b] = items;
  if (b && a.endsWith(' files') && b.endsWith(' files')) return `Cannot open ${a.slice(0, -6)} or ${b}`;
  return `Cannot open ${b ? `${a} or ${b}` : a}`;
}

export default {
  id: 'signin',
  nav: 'Sign in',
  title: (data) => (data ? `Choose who you are at ${data.org}` : 'Choose who you are'),
  intro: () => 'Each person can open different documents. The assistant answers only from what that person may open.',
  render(ctx, root) {
    const { data } = ctx;
    const current = getState().role;
    const total = data.docs.length;
    const cards = data.firm.users.map((user) => {
      const count = data.docs.filter((doc) => allowed(user, doc)).length;
      const limit = count < total ? cannotLine(data, user) : null;
      return h('li', {},
        h('button', {
          class: 'role-card', type: 'button', 'aria-pressed': String(user.id === current),
          onclick: () => { setRole(user.id); ctx.go('ask'); },
        },
        h('span', { class: 'role-name' }, user.role, icon('arrow')),
        h('span', { class: 'role-person', text: `${user.name}, ${user.group_label}` }),
        h('span', { class: 'role-count' }, count === total
          ? ['All ', h('b', { text: String(total) }), ' documents']
          : [h('b', { text: String(count) }), ` of ${total} documents`]),
        limit && h('span', { class: 'role-limit' }, icon('lock'), h('span', { text: limit }))));
    });
    root.append(h('ul', { class: `roles roles-${Math.min(cards.length, 4)}` }, cards));
  },
};
