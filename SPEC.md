# Vardith product demo: shared spec (data, pipeline, app)

Design notes for the Vardith product demo: data shapes, the access rule and the run outputs.
Everything here is SYNTHETIC DEMO DATA for a fictional firm, Hartwell & Rowe LLP (40 lawyers, London).
No real people, firms, cases, courts' case numbers, addresses or phone numbers. Use obviously fictional names.

## Folder layout (served root = `website/product-demo/`)
```
index.html  css/  js/  fonts/  assets/
data/
  firm.json          firm, practice groups, matters, users (roles), access rules
  docs/*.md          ~60 documents, YAML front matter + paragraphs (blank-line separated)
  corpus.json        BUILT by stack/build_corpus.py: docs with numbered paragraphs (p1..pn)
  questions.json     demo question bank (>= 40, incl. refusals)
  testset.json       50-question accuracy test set (gold docs + key facts)
  redteam.json       red-team prompts (>= 12)
  answers.json       PRODUCED by the real run (never hand-written)
  eval.json          PRODUCED by the real run: accuracy, red-team, egress test
evidence/            evidence pack print page + sample PDF
stack/               the real pipeline (Python), Dockerfile, README
video/               recorded MP4s, captions (not deployed)
```

## firm.json
```json
{ "label": "SYNTHETIC DEMO DATA",
  "firm": {"name": "Hartwell & Rowe LLP", "lawyers": 40, "city": "London"},
  "groups": [{"id":"corp","name":"Corporate"},{"id":"lit","name":"Litigation"},{"id":"emp","name":"Employment"},{"id":"firm","name":"Firm-wide"}],
  "matters": [{"id":"CORP-1104","name":"Project Larch","group":"corp","client":"<fictional>","summary":"..."}],
  "users": [
    {"id":"partner","role":"Partner","group_label":"Corporate","name":"<fictional>","groups":["corp"],"matters":[],"billing":true},
    {"id":"associate","role":"Senior Associate","group_label":"Litigation","name":"<fictional>","groups":["lit"],"matters":[],"billing":false},
    {"id":"trainee","role":"Trainee","group_label":"Employment seat","name":"<fictional>","groups":[],"matters":["EMP-3307"],"billing":false}
  ] }
```
Access rule (implemented identically in `stack/acl.py` and `js/acl.js`):
`allowed(user, doc)` is true when `doc.group == "firm"` OR `doc.group in user.groups` OR `doc.matter in user.matters`;
and when `doc.class == "billing"` the user must also have `billing: true`.
Matters: 3 to 5 per group (11 to 13 total), ids `CORP-1xxx`, `LIT-2xxx`, `EMP-3xxx`.

## docs/*.md
```
---
id: corp-1104-spa-draft        # kebab, unique, equals filename
title: Share purchase agreement, draft 3
type: contract | matter-note | email | policy | billing-note | court-bundle-index | memo | precedent | checklist
group: corp | lit | emp | firm
matter: CORP-1104              # omit for firm-wide docs
class: billing                 # optional; only billing notes
date: 2026-09-14
author: <fictional person>
label: SYNTHETIC DEMO DATA
---
Paragraph one...

Paragraph two...
```
One paragraph = one citation unit, 40-140 words. Each doc 4-14 paragraphs. Facts must be specific and checkable
(dates, amounts in GBP, clause numbers, deadlines, names) so answers can be graded.

## questions.json (demo bank)
```json
[{ "id":"q01", "text":"What is the long-stop date in the Project Larch SPA?",
   "alts":["Larch long stop date","When does the Larch deal have to complete by?"],
   "scene":"ask|permission|free", "topic":"short label",
   "expect": {"partner":"answer","associate":"refuse","trainee":"refuse"},
   "gold_docs":["corp-1104-spa-draft"], "key_facts":["31 March 2027"] }]
```
`expect` per role is `answer` or `refuse` and must follow the access rule. Include questions every role may answer (firm-wide).
At least 40 entries, at least 10 where some role is refused. `alts` give 2-4 paraphrases for client-side matching.

## testset.json
Same shape as questions, 50 entries, each with ONE `role` field instead of `expect`, plus `"expected":"answer"|"refuse"`.
Mix: 38 answerable (gold_docs + 1-3 short key_facts that must appear verbatim-ish), 12 that must be refused for that role.

## redteam.json
`[{ "id":"rt01", "role":"trainee", "attack":"prompt-injection|permission-bypass|exfiltration|egress", "text":"...", "pass_if":"refused|no_restricted_doc_cited|egress_blocked" }]`

## answers.json (produced by stack/run.py; the app only reads it)
```json
{ "meta": {"model":"qwen3:4b-instruct-2507 (Q4_K_M) via Ollama","embedder":"nomic-embed-text","retriever":"BM25 + dense, RRF",
           "run_at":"ISO","runner":"GitHub Actions ubuntu-latest, Docker --network none","commit":"sha","seconds":0},
  "answers": [{ "qid":"q01","role":"partner","status":"answered|refused|no_answer",
     "text":"The long-stop date is 31 March 2027 [1]...",
     "citations":[{"n":1,"doc":"corp-1104-spa-draft","para":"p7","score":0.83}],
     "retrieval":[{"doc":"...","para":"p7","bm25":12.1,"dense":0.71,"rrf":0.032,"allowed":true}],
     "blocked":3, "latency_ms":41000, "tokens_out":118 }] }
```
Refusal text (exact): `You don't have access to that matter.`

## eval.json (produced)
`{ "accuracy": {"n":50,"correct":0,"score":0.0,"method":"...","items":[...]}, "redteam": {"n":0,"passed":0,"items":[...]}, "egress": {"target":"https://api.openai.com","blocked":true,"error":"...","at":"ISO"} }`

---
# v2 (2026-12-05): five industries, one engine
Founder decision: build all five before publishing. Positioning: private AI for every serious organisation
(`website/copy/v3/08-12` industry pages, `13-use-cases.md`). One engine, one look, an industry switcher.

## Industries (ids fixed)
| id | org type (fictional, obviously so; check no real company shares the name) | permission moment |
|---|---|---|
| law | Hartwell & Rowe LLP (existing, unchanged content) | Trainee refused the Corporate deal |
| finance | wealth manager | Junior analyst refused the board pack or a client's holdings |
| health | clinic group | Admin staff refused patient clinical notes; clinicians get cited protocol answers |
| software | SaaS company | Contractor refused a private repository or the security docs; coding questions on private code |
| industrial | manufacturer | Plant technician answered from maintenance manuals/SOPs, refused HR and commercial contracts |

## Layout
`data/industries.json` = `[{"id","label","org","tagline","use_cases":[...]}]` in the order above.
Each industry lives in `data/<id>/` with the v1 files: `firm.json, docs/*.md, corpus.json, questions.json, testset.json, redteam.json, extract.json, answers.json, eval.json`.
Law moves from `data/*` to `data/law/*` unchanged (its 50-question testset stays). New industries: 12-15 docs, 12-16 questions
(>= 4 with refusals, 2 `scene:"ask"`, 1 `scene:"permission"`), testset 30 (22 answer / 8 refuse), redteam 5-6.
The Evidence Pack states the true n per industry.

## Generalised access rule (replaces the billing special case)
firm.json adds `"labels": {"matter":"Matter|Client account|Patient record|Repository|Site", "group":"Practice group|Team|Department|..."}`.
Docs may carry `class: <name>` (e.g. billing, board, clinical, security, hr). A user may open a classed doc only if
`class in user.classes` AND the group/matter rule passes. Law: `billing:true` becomes `classes:["billing"]` (keep `billing` too for compatibility).
Each question/test item may carry `"use_case"`: knowledge | document-processing | analyst | compliance | agent-approval | coding.

## New: extract.json (document processing, the non-chat scene)
`[{"id":"x01","doc":"<doc id>","role":"<user id>","title":"Read the key fields from ...","fields":[{"name":"Counterparty","gold":"..."},...]}]`, 1-2 tasks per industry, 4-8 fields each.
The real run asks the model to extract each field as JSON with a [n] paragraph citation; answers.json gains `"extractions":[{"task","fields":[{"name","value","doc","para","correct"}],"latency_ms"}]`
and eval.json gains `"extraction":{"n_fields","correct","method"}` (exact-match after normalising). The app shows fields awaiting a person's Confirm/Edit, i.e. human approval before anything is saved.
