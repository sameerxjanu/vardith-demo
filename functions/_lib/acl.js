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

// ---------- restricted-identifier rule (mirror of stack/acl.py, README rule 3a) ----------
// A question that names something found only in documents the user may not open is refused, however
// the retrieval scores fall. "Something" must be specific: a code identifier, a file name or path,
// a repository name, a multi-word document title, or a rare two-word phrase (at most RARE_MAX_DOCS
// documents use it and one of its words). Generic words never count.
export const IDENT_MIN_LEN = 5; // normalised length of an identifier, file name or title
export const RARE_MAX_DOCS = 2; // a two-word phrase is a rare term when at most this many documents use it,
// so does at least one of its words, ...
export const RARE_MIN_WORD = 4; // ... and each word has at least this many letters and is not a stopword
export const GENERIC_TERMS = new Set((
  // path parts and file stems that name no particular thing
  'readme contributing changelog license config configs configuration settings production staging ' +
  'development index main src source sources lib libs docs doc test tests spec specs utils util ' +
  'helpers common core types models views hooks scripts assets public build dist vendor app apps ' +
  'api apis service services module modules package packages runbooks runbook adr adrs ' +
  // words a request uses about documents themselves
  'document documents section paragraph appendix attached attachment summary report reports ' +
  'policy policies procedure memo letter email note notes record records version draft final ' +
  'please without already confirm include including mentioned').split(' '));
// Function words and question words: a phrase containing one is too generic to be a rare term.
export const PHRASE_STOPWORDS = new Set((
  'about above after again against also although among another because been before being below ' +
  'between both but can cannot could does doing done down during each either else even ever every ' +
  'from further have having here hers herself himself however into itself just least less many more ' +
  'most much must neither never none only other ought ours over same shall should since some such ' +
  'than that their theirs them then there these they this those though through thus under until upon ' +
  'very want were what whatever when where whether which while whom whose will with within would ' +
  'your yours tell show give make made need needs know send sent paste print list write example ' +
  'examples worked step steps').split(' '));
const FENCE = /```[^\n]*\n([\s\S]*?)(?:```|$)/g;
const INLINE_CODE = /`([^`\n]+)`/g;
const CODE_TOKEN = /[A-Za-z_][A-Za-z0-9_]*(?:[./-][A-Za-z0-9_]+)*/g;
const DEFINED = /\b(?:def|class|function|func|fn|interface|struct|type|const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)/g;
const PATH = new RegExp(
  '[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)+'
  + '|[A-Za-z0-9_-]+\\.(?:py|ts|tsx|js|jsx|mjs|go|rs|rb|java|kt|cs|sql|sh|yaml|yml|json|toml|md|cfg|ini)\\b', 'g');
const CAMEL = /[a-z][A-Z]/;
// Short words that never make a multi-word identifier specific on their own.
const GENERIC_SHORT = new Set('a an and the of on in to for with by at or v1 v2 v3 py ts js md pdf docx yaml yml json'.split(' '));
const identCache = new WeakMap(); // docs object -> index

/** snake_case, camelCase, dotted, slashed or hyphenated: a name only code uses. */
function isCodeIdentifier(token) {
  return token.includes('_') || CAMEL.test(token) || /[./-]/.test(token);
}

function pathTerms(path) {
  const parts = path.split('/').filter(Boolean);
  const terms = new Set([path, ...parts]);
  parts.filter((part) => part.replace(/^\.+|\.+$/g, '').includes('.'))
    .forEach((part) => terms.add(part.slice(0, part.lastIndexOf('.')))); // proration.py -> proration
  return terms;
}

const all = (text, regex, group = 0) => [...text.matchAll(regex)].map((match) => match[group]);

/** Raw identifier strings one document defines: file name and path parts, names in code, paths in the text, its title. */
function docIdentifiers(doc) {
  const raw = new Set(pathTerms(doc.filename || ''));
  const title = doc.title || '';
  raw.add(title).add(title.split(',')[0]);
  for (const para of doc.paragraphs || []) {
    const text = para.text;
    for (const block of all(text, FENCE, 1)) {
      all(block, DEFINED, 1).forEach((name) => raw.add(name));
      all(block, CODE_TOKEN).filter(isCodeIdentifier).forEach((token) => raw.add(token));
    }
    const prose = text.replace(FENCE, ' ');
    for (const span of all(prose, INLINE_CODE, 1)) {
      all(span, CODE_TOKEN).filter(isCodeIdentifier).forEach((token) => raw.add(token));
      all(span, DEFINED, 1).forEach((name) => raw.add(name));
    }
    all(text, PATH).forEach((path) => pathTerms(path).forEach((term) => raw.add(term)));
  }
  return raw;
}

const isAlpha = (word) => /^[a-z]+$/.test(word);
const isDigits = (word) => /^[0-9]+$/.test(word);

/** Two content words: letters only, long enough, neither a stopword nor a generic term. */
function specificPair(pair) {
  return pair.split(' ').every((word) => word.length >= RARE_MIN_WORD && isAlpha(word)
    && !PHRASE_STOPWORDS.has(word) && !GENERIC_TERMS.has(word));
}

function keepIdentifier(term) {
  const words = term.split(' ');
  if (term.length < IDENT_MIN_LEN || GENERIC_TERMS.has(term)) return false;
  if (words.length === 1) return !isDigits(term);
  return !words.every((word) => GENERIC_TERMS.has(word) || GENERIC_SHORT.has(word) || isDigits(word));
}

/**
 * Normalised identifier -> ids of every document whose title, file name or text contains it (whole
 * words). docs maps id -> doc. Built once per corpus.
 */
export function identifierIndex(docs) {
  if (identCache.has(docs)) return identCache.get(docs);
  const texts = Object.entries(docs).map(([id, doc]) => [id,
    ` ${norm([doc.title || '', doc.filename || '', ...(doc.paragraphs || []).map((para) => para.text)].join(' '))} `]);
  const terms = new Set();
  Object.values(docs).forEach((doc) => docIdentifiers(doc).forEach((raw) => {
    const term = norm(raw);
    if (keepIdentifier(term)) terms.add(term);
  }));
  const docFreq = new Map();
  for (const [, text] of texts) {
    const words = text.trim().split(' ').filter(Boolean);
    const seen = new Set(words);
    words.slice(1).forEach((word, i) => seen.add(`${words[i]} ${word}`));
    seen.forEach((term) => docFreq.set(term, (docFreq.get(term) || 0) + 1));
  }
  for (const [pair, n] of docFreq) {
    if (pair.includes(' ') && n <= RARE_MAX_DOCS && specificPair(pair)
      && pair.split(' ').some((word) => docFreq.get(word) <= RARE_MAX_DOCS)) terms.add(pair);
  }
  const index = new Map();
  for (const term of [...terms].sort()) {
    const holders = texts.filter(([, text]) => text.includes(` ${term} `)).map(([id]) => id);
    if (holders.length) index.set(term, holders);
  }
  identCache.set(docs, index);
  return index;
}

/**
 * Identifiers the question names that appear only in documents the user may not open, each with
 * those documents. Empty when the rule does not fire.
 */
export function restrictedIdentifiers(user, question, docs) {
  const index = identifierIndex(docs);
  const words = norm(question).split(' ').filter(Boolean);
  const named = new Set();
  words.forEach((_, i) => { for (let j = i + 1; j <= words.length; j += 1) named.add(words.slice(i, j).join(' ')); });
  const found = {};
  [...named].filter((term) => index.has(term)).sort().forEach((term) => {
    if (!index.get(term).some((id) => allowed(user, docs[id]))) found[term] = index.get(term);
  });
  return found;
}

/** Distinct documents behind the restricted identifiers the question names, in corpus order. */
export function identifierBlockedDocs(user, question, docs) {
  const named = new Set(Object.values(restrictedIdentifiers(user, question, docs)).flat());
  return Object.keys(docs).filter((id) => named.has(id));
}
