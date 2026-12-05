// Tunables for the live demo endpoint. Wrangler vars with the same names override the model and gate.
export const DEFAULT_MODEL = '@cf/ibm-granite/granite-4.0-h-micro';
export const TOP_K = 5; // paragraphs shown to the model
export const MAX_OUTPUT_TOKENS = 220;
export const TEMPERATURE = 0;
export const AI_START_TIMEOUT_MS = 20000;

// Topic gate: share (0 to 1) of the question's BM25 idf weight that the best paragraph must cover.
// Below it the question is not about the demo documents and the model is not called.
export const TOPIC_MIN_COVERAGE = 0.3;
// Same windows as stack/acl.py: refuse when each of the best REFUSE_TOP_N unfiltered hits is denied,
// unless an allowed firm-wide paragraph ranks in the best FIRM_WIDE_WINDOW.
export const REFUSE_TOP_N = 2;
export const FIRM_WIDE_WINDOW = 4;
// Live endpoint only (BM25 without a dense retriever): refuse when the best denied paragraph scores at
// least DENY_RATIO times the best allowed one, unless an allowed firm-wide paragraph scores at least
// FIRM_HIT_SHARE of the best hit.
export const DENY_RATIO = 1;
// Named, open matter: refuse when a closed-class top paragraph covers this much more of the question
// (share of idf weight, 0 to 1) than the best paragraphs the user may open.
export const CLOSED_CLASS_MARGIN = 0.2;
export const FIRM_HIT_SHARE = 0.5;

export const QUESTION_MIN = 3;
export const QUESTION_MAX = 300;
export const BODY_MAX_BYTES = 2048;
export const SESSION_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export const RATE_PER_MINUTE = 6;
export const RATE_PER_DAY = 40;
export const RATE_MAX_KEYS = 5000;
// All visitors together, per isolate, for requests that reach the model.
export const GLOBAL_PER_MINUTE = 30;
export const GLOBAL_PER_DAY = 1500;

export const REFUSAL_TEXT = "You don't have access to that matter.";
const REFUSAL_MAX = 200;

/**
 * Each industry words its own refusal in firm.json `access_rules.refusal` (`refusal_text` in older
 * files); the SPEC text is the fallback.
 */
export function refusalText(firm) {
  const rules = (firm && firm.access_rules) || {};
  const text = rules.refusal ?? rules.refusal_text;
  return typeof text === 'string' && text.trim() && text.length <= REFUSAL_MAX ? text.trim() : REFUSAL_TEXT;
}
export const NO_ANSWER_TEXT = "I can't find that in the documents you can open.";
export const offTopicText = (org) => `This demo only covers the synthetic documents of ${org}. Ask about those.`;
export const INDUSTRY_PATTERN = /^[a-z][a-z0-9-]{1,23}$/;
export const NOT_IN_SOURCES = 'NOT_IN_SOURCES';

export function modelFor(env) {
  return (env && typeof env.AI_MODEL === 'string' && env.AI_MODEL.trim()) || DEFAULT_MODEL;
}

export function gateOptions(env) {
  const value = Number(env && env.TOPIC_MIN_COVERAGE);
  return Number.isFinite(value) && value > 0 && value <= 1 ? { minCoverage: value } : {};
}
