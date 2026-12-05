// Runs against the real data/<industry>/ files when they exist: the pre-model decision must agree with
// each question bank, and no source may ever come from a document the role cannot open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { allowed } from '../_lib/acl.js';
import { decide } from '../_lib/pipeline.js';
import { buildIndex } from '../_lib/retrieve.js';

const dataDir = new URL('../../data/', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, dataDir), 'utf8'));
const ready = (id) => ['firm.json', 'corpus.json', 'questions.json'].every((name) => existsSync(new URL(`${id}/${name}`, dataDir)));
const INDUSTRIES = ['law', 'finance', 'healthcare', 'software', 'industrial'];
// Over every paraphrase. Short paraphrases ("Appointment lengths") can stop at the topic gate; the app
// matches those to the recorded bank before it ever calls the live endpoint. Main wordings must agree exactly.
const MIN_AGREEMENT = 0.9;

for (const id of INDUSTRIES) {
  test(`real data, ${id}: refusals match questions.json and sources are always allowed`, { skip: !ready(id) && `data/${id} is not built yet` }, () => {
    const firm = read(`${id}/firm.json`);
    const index = buildIndex(read(`${id}/corpus.json`), firm.matters);
    const wrongRefusals = [];
    let total = 0;
    let agree = 0;
    for (const item of read(`${id}/questions.json`)) {
      for (const [role, expected] of Object.entries(item.expect)) {
        const user = firm.users.find((candidate) => candidate.id === role);
        assert.ok(user, `${item.id}: unknown role ${role}`);
        for (const text of [item.text, ...(item.alts || [])]) {
          const result = decide(text, user, firm, index);
          assert.ok(result.sources.every((hit) => allowed(user, index.docs[hit.doc])), `${role}: ${text}`);
          const refused = result.status === 'refused';
          if (text === item.text && refused !== (expected === 'refuse')) wrongRefusals.push(`${item.id} ${role}: ${text} -> ${result.status}`);
          total += 1;
          agree += (refused ? 'refuse' : result.status === 'answer' ? 'answer' : 'other') === expected ? 1 : 0;
        }
      }
    }
    assert.deepEqual(wrongRefusals, []);
    assert.ok(agree / total >= MIN_AGREEMENT, `only ${agree} of ${total} decisions agree with questions.json`);
  });
}

test('data/industries.json, when present, lists industries the endpoint can load', { skip: !existsSync(new URL('industries.json', dataDir)) && 'data/industries.json is not written yet' }, () => {
  const ids = read('industries.json').map((entry) => entry.id);
  assert.ok(ids.length >= 1 && ids.every((id) => /^[a-z][a-z0-9-]{1,23}$/.test(id)));
});

// The prompt change made after law t03, t16, t34, finance t05 and software t09 failed is disclosed on the
// Evidence Pack page and PDF of those industries only (stack/grade.py prompt_fix_disclosure).
test('the Evidence Pack discloses the prompt change for the industries whose test items were used', async () => {
  const { promptFixDisclosure } = await import('../../js/evidence-render.js');
  const law = 'Score = correct / n. The answer prompt was changed after law test items t03, t16 and t34 failed in run 47563727129: each source now shows the name of its matter or project.';
  const finance = 'The answer prompt was changed after finance test item t05 failed in run 47563727129: each source.';
  assert.match(promptFixDisclosure(law), /^Disclosure: the instructions given to the AI model were changed after test questions t03, t16 and t34 failed in an earlier run\./);
  assert.match(promptFixDisclosure(law), /So these questions are not a blind test\.$/);
  assert.match(promptFixDisclosure(finance), /after test question t05 failed.*So this question is not a blind test\.$/s);
  assert.equal(promptFixDisclosure('Graded by code. Disclosure: the matter-name rules were adjusted.'), '');
  assert.equal(promptFixDisclosure(undefined), '');
  for (const text of [promptFixDisclosure(law), promptFixDisclosure(finance)]) {
    assert.ok(!/[\u2014!]|seamless|leverage|unlock|empower|transform|journey|robust|cutting-edge/i.test(text), text);
  }
});
