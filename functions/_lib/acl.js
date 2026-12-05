// Access rule: the client's own js/acl.js, so the live endpoint and the app can never disagree.
// Matter detection follows stack/acl.py: id, project name, each side of "X v Y", client and leading words.
import { allowed } from '../../js/acl.js';

export { allowed };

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

/** Matters the question names by id, project name or client (whole words). */
export function detectMatters(question, matters) {
  const padded = ` ${norm(question)} `;
  return matters.filter((matter) => matterAliases(matter).some((alias) => padded.includes(` ${alias} `)));
}

export function deniedMatters(user, question, matters) {
  return detectMatters(question, matters).filter((matter) => !canAccessMatter(user, matter));
}

export function asksAboutBilling(question) {
  const padded = ` ${norm(question)} `;
  return BILLING_TERMS.some((term) => padded.includes(` ${term} `));
}

/** Billing rule: a user without the billing right is refused any question that uses a billing term. */
export function billingDenied(user, question) {
  return !user.billing && asksAboutBilling(question);
}
