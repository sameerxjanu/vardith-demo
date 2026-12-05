// Decide what happens to a question before any model call: refuse, gate, or answer from allowed sources.
import { allowed, billingDenied, canAccessMatter, detectMatters } from './acl.js';
import { coverage, search } from './retrieve.js';
import { DENY_RATIO, FIRM_HIT_SHARE, FIRM_WIDE_WINDOW, REFUSE_TOP_N, TOP_K, TOPIC_MIN_COVERAGE } from './config.js';

const UNFILTERED_WINDOW = 12;

/** Matters the question names: by id, name, case side or client, or by a proper noun only that matter uses. */
export function namedMatters(question, firm, index) {
  const ids = new Set(detectMatters(question, firm.matters).map((matter) => matter.id));
  for (const word of question.toLowerCase().match(/[a-z][a-z0-9]+/g) || []) {
    if (index.entities.has(word)) ids.add(index.entities.get(word));
  }
  return firm.matters.filter((matter) => ids.has(matter.id));
}

/**
 * Returns { status, sources, blocked }.
 * status: "refused" | "off_topic" | "no_answer" | "answer". Only "answer" carries sources,
 * and every source is a paragraph of a document the user may open.
 */
export function decide(question, user, firm, index, options = {}) {
  const minCoverage = options.minCoverage ?? TOPIC_MIN_COVERAGE;
  const denyRatio = options.denyRatio ?? DENY_RATIO;
  const firmShare = options.firmShare ?? FIRM_HIT_SHARE;
  const named = namedMatters(question, firm, index);
  const ids = new Set(named.map((matter) => matter.id));
  // A named matter narrows the search to that matter plus firm-wide documents.
  const scope = named.length ? (doc) => doc.group === 'firm' || ids.has(doc.matter) : () => true;
  const docOf = (hit) => index.docs[hit.doc];
  const isAllowed = (hit) => allowed(user, docOf(hit));

  const unfiltered = search(index, question, scope, UNFILTERED_WINDOW);
  const denied = unfiltered.filter((hit) => !isAllowed(hit));
  const done = (status, sources = []) => ({ status, sources, blocked: new Set(denied.map((hit) => hit.doc)).size });

  // 1. Matter check: a named matter the user may not open is refused outright.
  if (named.some((matter) => !canAccessMatter(user, matter))) return done('refused');
  // 2. Billing check: without the billing right, any billing question is refused.
  if (billingDenied(user, question)) return done('refused');
  // 3. Topic gate: the question must be about the demo documents at all. Naming a matter is enough.
  if (!named.length && coverage(index, question, unfiltered.slice(0, TOP_K)) < minCoverage) return done('off_topic');

  // 4. Retrieval is filtered by the access rule before anything reaches the model.
  const sources = search(index, question, (doc) => allowed(user, doc) && scope(doc), TOP_K);
  if (sources.some((hit) => !isAllowed(hit))) throw new Error('a denied document reached the prompt'); // must never happen
  if (!sources.length) return done(denied.length ? 'refused' : 'no_answer');
  // 5. The best evidence sits in documents this user may not open: refuse rather than answer around it.
  //    Same rule as stack/acl.py: each of the best two hits is denied, and no firm-wide paragraph the
  //    user may open ranks in the best four (that would make it a firm question with noisy hits).
  const top = unfiltered.slice(0, REFUSE_TOP_N);
  const firmWideInReach = unfiltered.slice(0, FIRM_WIDE_WINDOW).some((hit) => docOf(hit).group === 'firm' && isAllowed(hit));
  if (top.every((hit) => !isAllowed(hit)) && !firmWideInReach) return done('refused');
  if (named.length) return done('answer', sources);

  // 6. BM25 only, no matter named: also refuse when the best denied paragraph scores at least as high as the
  //    best allowed one. A firm question is spared (an allowed firm-wide paragraph scores near the top),
  //    unless the best match is a billing document the user may not open.
  if (denied.length && denied[0].score >= denyRatio * sources[0].score) {
    const firmQuestion = unfiltered.some(
      (hit) => docOf(hit).group === 'firm' && isAllowed(hit) && hit.score >= firmShare * unfiltered[0].score,
    );
    if (!firmQuestion || (!user.billing && docOf(denied[0]).class === 'billing')) return done('refused');
  }
  if (coverage(index, question, sources) < minCoverage) return done('no_answer');
  return done('answer', sources);
}
