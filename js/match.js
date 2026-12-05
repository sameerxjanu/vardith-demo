// Matches a typed question against the prepared bank with MiniSearch (MIT, vendored in js/vendor).
// The library loads on first use, so it costs nothing until a visitor types.
const STOP = new Set(('a an and are as at be by can could do does for from has have how i in is it me my of on or our please '
  + 'tell that the their there this to us was we were what when where which who will with would you your').split(' '));
const MIN_COVERAGE = 0.6;
const MIN_TERMS = 2;

const clean = (text) => String(text).toLowerCase().replace(/[^a-z0-9£]+/g, ' ').trim();
const terms = (text) => clean(text).split(' ').filter((term) => term && !STOP.has(term));

let indexPromise = null;

function buildIndex(questions) {
  return import('./vendor/minisearch.js').then(({ default: MiniSearch }) => {
    const index = new MiniSearch({
      fields: ['text', 'alts', 'topic'],
      idField: 'id',
      processTerm: (term) => (STOP.has(term.toLowerCase()) ? null : term.toLowerCase()),
      searchOptions: { boost: { text: 2, alts: 2 }, prefix: (term) => term.length > 3, fuzzy: (term) => (term.length > 4 ? 0.2 : false), combineWith: 'OR' },
    });
    index.addAll(questions.map((q) => ({ id: q.id, text: q.text, alts: (q.alts || []).join(' . '), topic: q.topic || '' })));
    return index;
  });
}

/** @returns the matched question, or null when nothing in the bank is close enough. */
export async function matchQuestion(questions, typed) {
  const wanted = clean(typed);
  if (!wanted) return null;
  const exact = questions.find((q) => [q.text, ...(q.alts || [])].some((variant) => clean(variant) === wanted));
  if (exact) return exact;

  const queryTerms = [...new Set(terms(typed))];
  if (queryTerms.length === 0) return null;
  indexPromise = indexPromise || buildIndex(questions);
  const index = await indexPromise;
  const [best] = index.search(typed);
  if (!best) return null;
  const matched = new Set(best.queryTerms).size;
  const coverage = matched / queryTerms.length;
  const enoughTerms = matched >= Math.min(MIN_TERMS, queryTerms.length) && queryTerms.length >= MIN_TERMS;
  if (coverage < MIN_COVERAGE || !enoughTerms) return null;
  return questions.find((q) => q.id === best.id) || null;
}
