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
