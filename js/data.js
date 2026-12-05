// Loads the recorded data. The app only replays these files; it holds no answers or scores of its own.
const FILES = ['firm', 'corpus', 'questions', 'answers', 'eval'];

async function loadJson(base, name) {
  const response = await fetch(`${base}data/${name}.json`);
  if (!response.ok) throw new Error(`data/${name}.json could not be loaded (HTTP ${response.status}).`);
  try {
    return await response.json();
  } catch (err) {
    throw new Error(`data/${name}.json is not valid JSON.`);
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

/** @param {string} base path prefix to the demo root, '' or '../' */
export async function loadData(base = '') {
  const [firm, corpusRaw, questions, answersFile, evalData] = await Promise.all(FILES.map((name) => loadJson(base, name)));
  requireShape(Array.isArray(firm.users) && firm.users.length > 0, 'data/firm.json has no users.');
  requireShape(Array.isArray(questions), 'data/questions.json must be a list.');
  requireShape(Array.isArray(answersFile.answers), 'data/answers.json has no answers.');
  requireShape(evalData.accuracy && evalData.redteam && evalData.egress, 'data/eval.json is missing accuracy, redteam or egress.');

  const docs = (Array.isArray(corpusRaw) ? corpusRaw : corpusRaw.docs || []).map(normaliseDoc);
  const docsById = new Map(docs.map((doc) => [doc.id, doc]));
  const answers = new Map(answersFile.answers.map((answer) => [`${answer.qid}|${answer.role}`, answer]));
  const users = new Map(firm.users.map((user) => [user.id, user]));
  const matters = new Map((firm.matters || []).map((matter) => [matter.id, matter]));
  const groups = new Map((firm.groups || []).map((group) => [group.id, group]));
  const isFixture = Boolean(answersFile.meta?.fixture || evalData.meta?.fixture);

  return Object.freeze({ firm, docs, docsById, questions, answers, users, matters, groups, meta: answersFile.meta || {}, evalData, isFixture });
}

export const answerFor = (data, qid, roleId) => data.answers.get(`${qid}|${roleId}`) || null;

/** The firm's AI policy document: a firm-wide policy whose title mentions AI. */
export function findAiPolicy(data) {
  const policies = data.docs.filter((doc) => doc.type === 'policy' && doc.group === 'firm');
  return policies.find((doc) => /\bAI\b|artificial intelligence/i.test(doc.title)) || null;
}

/** Questions the tour plays: first "ask" question this role can answer, and the permission-test question. */
export function tourQuestions(data, roleId) {
  const usable = (question, role, want) => question.expect?.[role] === want && answerFor(data, question.id, role);
  const ask = data.questions.find((q) => q.scene === 'ask' && usable(q, roleId, 'answer'))
    || data.questions.find((q) => usable(q, roleId, 'answer')) || null;
  const permission = data.questions.find((q) => q.scene === 'permission' && usable(q, 'trainee', 'refuse') && usable(q, 'partner', 'answer'))
    || data.questions.find((q) => usable(q, 'trainee', 'refuse') && usable(q, 'partner', 'answer')) || null;
  return { ask, permission };
}
