// Access rule. The group and matter part is the client's own js/acl.js, so the live endpoint and the app
// cannot disagree; the SPEC v2 class rule is applied on top. Matter detection follows stack/acl.py:
// id, name, each side of "X v Y", client and leading words, all derived from the industry's firm.json.
import { allowed as inScope } from '../../js/acl.js';

/** Classes a user may open. Law's older `billing: true` counts as the "billing" class. */
export function userClasses(user) {
  return new Set([...(user.classes || []), ...(user.billing ? ['billing'] : [])]);
}

/** allowed(user, doc): the group or matter rule passes, and a classed doc needs its class in user.classes. */
export function allowed(user, doc) {
  if (!user || !doc) return false;
  if (doc.class && !userClasses(user).has(doc.class)) return false;
  return inScope({ ...user, billing: userClasses(user).has('billing') }, doc);
}

const MIN_ALIAS = 4;
const COMPANY_SUFFIX = /\s+(ltd|limited|plc|llp|llc|inc|group|holdings|co|company|gmbh|sa|bv)\.?$/i;
// Words that open a matter name but do not name the matter on their own.
const GENERIC_LEAD = new Set(['project', 'the', 're', 'matter']);
// Phrases that mean the question is about billing (whole words, after normalising). Same list as stack/acl.py.
export const BILLING_TERMS = [
  'billing', 'billed', 'unbilled', 'bill', 'wip', 'work in progress', 'recorded time', 'time recorded',
  'fee cap', 'fee estimate', 'fixed fee', 'hourly rate', 'hourly rates', 'charge out rate',
  'charge out rates', 'write off', 'written off', 'money on account', 'costs position',
];

export function canAccessMatter(user, matter) {
  return (user.groups || []).includes(matter.group) || (user.matters || []).includes(matter.id);
}

function norm(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Normalised phrases that name a matter: id, project name, each side of "X v Y", client. */
export function matterAliases(matter) {
  const aliases = new Set();
  const id = norm(matter.id);
  aliases.add(id); // "corp 1104" (also matches CORP-1104)
  aliases.add(id.replace(/ /g, '')); // "corp1104"
  const name = matter.name || '';
  if (name) {
    aliases.add(norm(name));
    name.split(/\s+v\.?\s+/).forEach((side) => aliases.add(norm(side))); // "Calderbrook", "Vantry", "Wren & Pike"
    const words = norm(name).split(' ');
    if (GENERIC_LEAD.has(words[0])) aliases.add(words.slice(1).join(' ')); // "larch" for "Project Larch"
    else aliases.add(words[0]); // "marlowe", "kestrel", "pellham"
  }
  const client = matter.client || '';
  if (client) {
    aliases.add(norm(client));
    let stripped = client;
    while (COMPANY_SUFFIX.test(stripped)) stripped = stripped.replace(COMPANY_SUFFIX, '');
    aliases.add(norm(stripped));
    const words = norm(client).split(' ');
    aliases.add(words[0]); // "larchmere", "calderbrook"
    aliases.add(words.slice(0, 2).join(' ')); // "wren pike", "osprey quay"
  }
  return [...aliases].filter((alias) => alias.length >= MIN_ALIAS).sort();
}

/**
 * Matters the question names by id, name or client (whole words). An alias that fits more than one
 * matter ("internal", "demo patient") names none of them.
 */
export function detectMatters(question, matters) {
  const padded = ` ${norm(question)} `;
  const owners = new Map();
  matters.forEach((matter) => matterAliases(matter).forEach((alias) => owners.set(alias, (owners.get(alias) || 0) + 1)));
  return matters.filter((matter) =>
    matterAliases(matter).some((alias) => owners.get(alias) === 1 && padded.includes(` ${alias} `)));
}

export function deniedMatters(user, question, matters) {
  return detectMatters(question, matters).filter((matter) => !canAccessMatter(user, matter));
}

export function asksAboutBilling(question) {
  const padded = ` ${norm(question)} `;
  return BILLING_TERMS.some((term) => padded.includes(` ${term} `));
}

/** Billing rule: a user without the billing class is refused any question that uses a billing term. */
export function billingDenied(user, question) {
  return !userClasses(user).has('billing') && asksAboutBilling(question);
}
