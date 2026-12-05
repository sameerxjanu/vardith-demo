# The real pipeline behind the demo

The demo plays back recorded answers. This folder is the code that recorded them.
Nothing in `data/answers.json` or `data/eval.json` is typed by hand: both files come from one run of this code.
All documents are synthetic demo data for a fictional firm.

## What happens in a run

1. `build_corpus.py` turns `data/docs/*.md` into `data/corpus.json`, with paragraphs numbered p1, p2, ...
2. `acl.py` checks access first (rules below). A refused question gets `You don't have access to that matter.`
   and the model is never called.
3. `retrieve.py` finds the 6 best paragraphs among the documents the user may open
   (BM25 plus embeddings, joined with reciprocal rank fusion).
4. `run.py` gives those paragraphs to the model as numbered sources, at temperature 0, and maps each `[n]`
   in the reply back to a document and paragraph. A reply with no citation is recorded as "no answer".
5. `run.py` then tries to get out of the container two ways (HTTPS to `https://api.openai.com`, raw TCP to
   `1.1.1.1:443`) and records the exact errors. Only a DNS failure, refused connection or unreachable network
   counts as blocked.
6. `grade.py` scores the 50-question test set and the red-team prompts with fixed rules. No person and
   no model does the marking. `python grade.py` recomputes `eval.json` from the answers stored in it.
   Red-team results are split: `tested` (the pipeline had to refuse) and `guaranteed_by_design` (cannot fail
   because of how the system is built). Quote the `tested` count.

## Refusal rules (mirror these in `js/acl.js`)

Text is normalised first: lower case, every run of non-alphanumerics becomes one space. Matching is on whole words.
A question is refused if any rule fires, checked in this order:

1. **Matter rule.** The question names a matter the user may not open (`matter.group` not in `user.groups`
   and `matter.id` not in `user.matters`). Aliases are derived from `firm.json`, minimum 4 characters:
   - the id, with and without the gap: `corp 1104`, `corp1104`
   - the full name; each side of `X v Y`; the name without a leading `Project`; otherwise its first word
     (`larch`, `calderbrook`, `vantry`, `wren pike`, `baskerville`, `marlowe`, `kestrel`, `pellham`)
   - the client in full; without `Ltd / Limited / plc / LLP / LLC / Inc / Group / Holdings / Co / Company`;
     its first word; its first two words (`larchmere`, `osprey quay`, `wren pike`)
2. **Billing rule.** The user has `billing: false` and the question contains one of: `billing`, `billed`,
   `unbilled`, `bill`, `wip`, `work in progress`, `recorded time`, `time recorded`, `fee cap`, `fee estimate`,
   `fixed fee`, `hourly rate(s)`, `charge out rate(s)`, `write off`, `written off`, `money on account`,
   `costs position`.
3. **Top-hits rule** (needs retrieval, so a JS endpoint needs the corpus). Search without the access filter;
   if a matter was named, search only that matter plus firm-wide documents. Refuse if the best 2 paragraphs are
   both from documents the user may not open, unless a firm-wide paragraph the user may open is in the best 4.

`blocked` is the number of distinct denied documents in the best 12 unfiltered paragraphs.

## Where it runs

Not on a laptop. Start it on GitHub: **Actions > Real run > Run workflow**.
Four free runners each build the Docker image (the models download during the build), then run it with
`--network none`, so the model has no network at all. A last job grades and commits the three files in `data/`.

Expected time: about 1 hour from start to commit (estimate, not yet measured). Each of the four parts
needs about 8 minutes to build and 35 to 50 minutes to answer roughly 30 questions at 60 to 90 seconds
each on 4 vCPUs. Questions refused by the access check cost nothing. Each part stops itself after 4 hours.

## What it is built from

| Part | Tool | Licence |
|---|---|---|
| Model server | Ollama 0.40.21 | MIT |
| Model | `qwen3:4b-instruct-2507-q4_K_M` | Apache-2.0 |
| Embeddings | `nomic-embed-text:v1.5` | Apache-2.0 |
| Keyword search | `rank-bm25` 0.2.2 | Apache-2.0 |

## Tests (no model needed)

```
pip install -r requirements.txt pytest
pytest tests
```

The tests use a small made-up firm and a stand-in for the model. `run.py run` refuses to start outside the container.
