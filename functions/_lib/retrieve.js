// BM25 over corpus paragraphs with MiniSearch (MIT, vendored at js/vendor/minisearch.js).
// Index text mirrors stack/retrieve.py. The stopword list is longer than the pipeline's: with no dense
// retriever beside it, BM25 alone must not rank paragraphs on words like "should", "my" or "tell".
import MiniSearch from '../../js/vendor/minisearch.js';

const STOPWORDS = new Set(
  ('a an and are as at be by did do does for from has have how in is it its of on or ' +
    'our that the their this to was we were what when which who will with ' +
    'about am any been but can could give had he her him his i if into me much many must my no not ' +
    'please s she should so some t tell than them then there these they those under up us would you your').split(' ')
);

export function tokenize(text) {
  const lowered = String(text).toLowerCase().replace(/(?<=\d),(?=\d{3}\b)/g, ''); // 450,000 -> 450000
  return (lowered.match(/[a-z0-9]+/g) || []).filter((term) => !STOPWORDS.has(term)).map(stem);
}

/** Crude suffix stripping so "fees" finds "fee" and "billed" finds "billing". Same on both sides of the index. */
export function stem(term) {
  if (/\d/.test(term)) return term;
  if (term.length > 4 && term.endsWith('ies')) return `${term.slice(0, -3)}y`;
  if (term.length > 5 && term.endsWith('ing')) return term.slice(0, -3);
  if (term.length > 5 && term.endsWith('ed')) return term.slice(0, -2);
  if (term.length > 3 && term.endsWith('s') && !term.endsWith('ss')) return term.slice(0, -1);
  return term;
}

/** One unit per paragraph. Returns { docs, units, engine }. */
export function buildIndex(corpus, matters) {
  const names = Object.fromEntries(matters.map((matter) => [matter.id, matter.name || '']));
  const docs = Object.fromEntries(corpus.docs.map((doc) => [doc.id, doc]));
  const units = corpus.docs.flatMap((doc) => {
    const header = [doc.title, doc.matter, names[doc.matter]].filter(Boolean).join(' ');
    return doc.paragraphs.map((para) => ({ doc: doc.id, para: para.id, text: para.text, header }));
  });
  const terms = units.map((unit) => new Set(tokenize(`${unit.header}. ${unit.text}`)));
  const docFrequency = new Map();
  terms.forEach((set) => set.forEach((term) => docFrequency.set(term, (docFrequency.get(term) || 0) + 1)));
  const engine = new MiniSearch({
    fields: ['indexText'],
    tokenize,
    processTerm: (term) => term,
    searchOptions: { combineWith: 'OR', prefix: false, fuzzy: false },
  });
  engine.addAll(units.map((unit, id) => ({ id, indexText: `${unit.header}. ${unit.text}` })));
  return {
    docs, units, engine, terms, docFrequency,
    entities: matterEntities(docs, units),
    classes: new Set(corpus.docs.map((doc) => doc.class).filter(Boolean)),
  };
}

/** Best paragraphs among documents where keep(doc) is true (all when keep is null). */
export function search(index, question, keep = null, topK = 5) {
  if (tokenize(question).length === 0) return [];
  const filter = keep ? (result) => keep(index.docs[index.units[result.id].doc]) : undefined;
  return index.engine
    .search(question, filter ? { filter } : {})
    .map((result) => ({ id: result.id, score: result.score }))
    .sort((a, b) => b.score - a.score || a.id - b.id)
    .slice(0, topK)
    .map(({ id, score }) => {
      const unit = index.units[id];
      return { id, doc: unit.doc, para: unit.para, text: unit.text, score: Math.round(score * 100) / 100 };
    });
}

function idf(index, term) {
  const n = index.docFrequency.get(term) || 0;
  return Math.log(1 + (index.units.length - n + 0.5) / (n + 0.5)); // BM25 inverse document frequency
}

/**
 * How much of the question the best hit covers, from 0 to 1: the BM25 idf weight of the question
 * terms found in one paragraph, over the weight of all question terms. Rare words count most, so
 * "capital of France" scores low even though "capital" appears in the corpus.
 */
export function coverage(index, question, hits) {
  const terms = [...new Set(tokenize(question))];
  const total = terms.reduce((sum, term) => sum + idf(index, term), 0);
  if (!total) return 0;
  const best = hits.reduce((top, hit) => {
    const found = terms.filter((term) => index.terms[hit.id].has(term));
    return Math.max(top, found.reduce((sum, term) => sum + idf(index, term), 0));
  }, 0);
  return Math.round((best / total) * 100) / 100;
}

const CALENDAR_WORDS = new Set(
  ('monday tuesday wednesday thursday friday saturday sunday january february march april june july ' +
    'august september october november december').split(' ')
);

/**
 * Proper nouns that belong to one matter: words always written with a capital, at least once in
 * mid-sentence, and found only in that matter's documents ("Pennywhistle", "Saltmarsh"). Asking
 * about one names the matter, even when firm.json does not list the word.
 * Returns Map(lowercase word -> matter id).
 */
export function matterEntities(docs, units, minLength = 5) {
  const seen = new Map(); // word -> { owners, proper, midSentence }
  for (const unit of units) {
    const owner = docs[unit.doc].matter || 'firm';
    for (const match of unit.text.matchAll(/[A-Za-z][A-Za-z0-9]+/g)) {
      const key = match[0].toLowerCase();
      const entry = seen.get(key) || { owners: new Set(), proper: true, midSentence: false };
      const capital = /^[A-Z][a-z]/.test(match[0]);
      entry.owners.add(owner);
      entry.proper = entry.proper && capital;
      entry.midSentence = entry.midSentence || (capital && /[a-z0-9,;]\s$/.test(unit.text.slice(0, match.index)));
      seen.set(key, entry);
    }
  }
  const entities = new Map();
  for (const [word, { owners, proper, midSentence }] of seen) {
    const [owner] = owners;
    const named = proper && midSentence && owners.size === 1 && owner !== 'firm';
    if (named && word.length >= minLength && !STOPWORDS.has(word) && !CALENDAR_WORDS.has(word)) entities.set(word, owner);
  }
  return entities;
}
