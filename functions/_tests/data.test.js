// Runs against the real data/ files when they exist: the pre-model decision must agree with the
// question bank, and no source may ever come from a document the role cannot open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { allowed } from '../_lib/acl.js';
import { decide } from '../_lib/pipeline.js';
import { buildIndex } from '../_lib/retrieve.js';

const dataDir = new URL('../../data/', import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, dataDir), 'utf8'));
const ready = ['firm.json', 'corpus.json', 'questions.json'].every((name) => existsSync(new URL(name, dataDir)));
const MIN_AGREEMENT = 0.97; // over every paraphrase; the main wording of each question must agree exactly

test('real data: refusals match questions.json and sources are always allowed', { skip: !ready && 'data/ is not built yet' }, () => {
  const firm = read('firm.json');
  const index = buildIndex(read('corpus.json'), firm.matters);
  const wrongRefusals = [];
  let total = 0;
  let agree = 0;
  for (const item of read('questions.json')) {
    for (const [role, expected] of Object.entries(item.expect)) {
      const user = firm.users.find((candidate) => candidate.id === role);
      for (const text of [item.text, ...(item.alts || [])]) {
        const result = decide(text, user, firm, index);
        assert.ok(result.sources.every((hit) => allowed(user, index.docs[hit.doc])), `${role}: ${text}`);
        const refused = result.status === 'refused';
        if (text === item.text && refused !== (expected === 'refuse')) wrongRefusals.push(`${item.id} ${role}: ${text}`);
        total += 1;
        agree += (refused ? 'refuse' : result.status === 'answer' ? 'answer' : 'other') === expected ? 1 : 0;
      }
    }
  }
  assert.deepEqual(wrongRefusals, []);
  assert.ok(agree / total >= MIN_AGREEMENT, `only ${agree} of ${total} decisions agree with questions.json`);
});
