// Loads the recorded data for one industry from data/<id>/.
// The app only replays these files; it holds no answers or scores of its own.
// boot.js preloads the same files (plus extract.json) for the industry in the address bar; keep the lists in step.
const FILES = ['firm', 'corpus', 'questions', 'answers', 'eval'];
const DEFAULT_INDUSTRY = 'law';
const DEFAULT_LABELS = { matter: 'Matter', group: 'Practice group' };

async function fetchJson(url, label, optional = false) {
  const response = await fetch(url);
  if (optional && !response.ok) return null;
  if (!response.ok) throw new Error(`${label} could not be loaded (HTTP ${response.status}).`);
  try {
    return await response.json();
  } catch (err) {
    if (optional) return null; // a static host may answer a missing file with an HTML page
    throw new Error(`${label} is not valid JSON.`);
  }
}

function normaliseDoc(doc) {
  const paragraphs = (doc.paragraphs || []).map((para, i) =>
    typeof para === 'string' ? { id: `p${i + 1}`, text: para } : { id: para.id || `p${i + 1}`, text: String(para.text || '') });
  return { ...doc, paragraphs };
}

function requireShape(condition, message) {
  if (!condition) throw new Error(message);
}

/** Industry id from ?industry=, checked against the list. Falls back to law. */
export function pickIndustry(industries) {
  const wanted = new URLSearchParams(window.location.search).get('industry');
  return industries.find((item) => item.id === wanted) || industries.find((item) => item.id === DEFAULT_INDUSTRY) || industries[0];
}

/** Ask the browser to fetch an industry's files in the background, so switching to it is quick. Once per industry. */
const prefetched = new Set();
export function prefetchIndustry(id, base = '') {
  if (prefetched.has(id) || !/^[a-z0-9-]+$/.test(id)) return;
  prefetched.add(id);
  [...FILES, 'extract'].forEach((name) => {
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'fetch';
    link.crossOrigin = 'anonymous';
    link.href = `${base}data/${id}/${name}.json`;
    document.head.append(link);
  });
}

export async function loadIndustries(base = '') {
  const list = await fetchJson(`${base}data/industries.json`, 'data/industries.json', true);
  return Array.isArray(list) && list.length ? list : [{ id: DEFAULT_INDUSTRY, label: 'Law' }];
}

/** @param {string} base path prefix to the demo root, '' or '../' */
export async function loadData(base = '') {
  // Each file is requested once per industry. The industry list and the likely industry's files load together.
  const fetchSet = (id) => {
    const set = Promise.all([
      ...FILES.map((name) => fetchJson(`${base}data/${id}/${name}.json`, `data/${id}/${name}.json`)),
      fetchJson(`${base}data/${id}/extract.json`, `data/${id}/extract.json`, true),
    ]);
    set.catch(() => {}); // a wrong guess is dropped below; a real failure is thrown again when awaited
    return set;
  };
  const wanted = new URLSearchParams(window.location.search).get('industry');
  const guess = /^[a-z0-9-]+$/.test(wanted || '') ? wanted : DEFAULT_INDUSTRY;
  const early = fetchSet(guess);
  const industries = await loadIndustries(base);
  const industry = pickIndustry(industries);
  const dir = `data/${industry.id}`;
  const [firm, corpusRaw, questions, answersFile, evalData, extractRaw] = await (industry.id === guess ? early : fetchSet(industry.id));
  requireShape(Array.isArray(firm.users) && firm.users.length > 0, `${dir}/firm.json has no users.`);
  requireShape(Array.isArray(questions), `${dir}/questions.json must be a list.`);
  requireShape(Array.isArray(answersFile.answers), `${dir}/answers.json has no answers.`);
  requireShape(evalData.accuracy && evalData.redteam && evalData.egress, `${dir}/eval.json is missing accuracy, redteam or egress.`);

  const docs = (Array.isArray(corpusRaw) ? corpusRaw : corpusRaw.docs || []).map(normaliseDoc);
  const docsById = new Map(docs.map((doc) => [doc.id, doc]));
  const extractions = new Map((answersFile.extractions || []).map((item) => [item.task, item]));
  return Object.freeze({
    industry, industries, firm, docs, docsById, questions,
    org: firm.firm?.name || industry.org || industry.label,
    labels: { ...DEFAULT_LABELS, ...(firm.labels || {}) },
    answers: new Map(answersFile.answers.map((answer) => [`${answer.qid}|${answer.role}`, answer])),
    users: new Map(firm.users.map((user) => [user.id, user])),
    matters: new Map((firm.matters || []).map((matter) => [matter.id, matter])),
    groups: new Map((firm.groups || []).map((group) => [group.id, group])),
    extractTasks: (Array.isArray(extractRaw) ? extractRaw : []).filter((task) => extractions.has(task.id) && docsById.has(task.doc)),
    extractions,
    meta: answersFile.meta || {},
    evalData,
    isFixture: Boolean(answersFile.meta?.fixture || evalData.meta?.fixture),
  });
}

/** Ids of the documents the access rules kept from an answer: `blocked_docs`, or the older `retrieval` list. */
export function blockedDocIds(answer) {
  if (Array.isArray(answer?.blocked_docs)) return [...new Set(answer.blocked_docs.map((item) => (typeof item === 'string' ? item : item?.doc || item?.id)).filter(Boolean))];
  return [...new Set((answer?.retrieval || []).filter((hit) => hit.allowed === false).map((hit) => hit.doc))];
}
/** How many documents the access rules blocked for this answer, as recorded by the run. */
export function blockedCount(answer) {
  if (Array.isArray(answer?.blocked_docs)) return blockedDocIds(answer).length;
  if (Number.isFinite(answer?.blocked_docs)) return answer.blocked_docs;
  return Number.isFinite(answer?.blocked) ? answer.blocked : blockedDocIds(answer).length;
}

export const answerFor = (data, qid, roleId) => data.answers.get(`${qid}|${roleId}`) || null;

const WANT = { answer: 'answered', refuse: 'refused' };
/** True when this role's recorded answer is exactly what the bank expects: a real answer or a real refusal. */
export function usable(data, question, roleId, want) {
  return question.expect?.[roleId] === want && answerFor(data, question.id, roleId)?.status === WANT[want];
}

/** Organisation-wide AI policy: a policy document whose title mentions AI. */
export function findAiPolicy(data) {
  const policies = data.docs.filter((doc) => doc.type === 'policy' && doc.group === 'firm');
  return policies.find((doc) => /\bAI\b|artificial intelligence/i.test(doc.title)) || null;
}

/** The question the Ask scene opens with for this role. */
export function tourAsk(data, roleId) {
  return data.questions.find((q) => q.scene === 'ask' && usable(data, q, roleId, 'answer'))
    || data.questions.find((q) => usable(data, q, roleId, 'answer')) || null;
}

/** The permission test: one question, the person who is refused and a person who gets the answer. */
export function tourPermission(data) {
  const roles = data.firm.users.map((user) => user.id);
  const pick = (question) => {
    const refused = [...roles].reverse().find((role) => usable(data, question, role, 'refuse'));
    const granted = roles.find((role) => usable(data, question, role, 'answer'));
    return refused && granted ? { question, refused: data.users.get(refused), granted: data.users.get(granted) } : null;
  };
  const staged = data.questions.filter((q) => q.scene === 'permission').map(pick).find(Boolean);
  return staged || data.questions.map(pick).find(Boolean) || null;
}
