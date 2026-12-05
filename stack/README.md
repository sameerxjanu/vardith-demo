# The real pipeline behind the demo

The demo plays back recorded answers. This folder is the code that recorded them.
Nothing in `data/<industry>/answers.json` or `eval.json` is typed by hand: both come from one run of this code.
All documents are synthetic demo data for fictional organisations. One engine serves every industry in
`data/industries.json`; each script takes `--industry <id>` (or `all`) and works in `data/<id>/`.

## What happens in a run

1. `build_corpus.py` turns `docs/*.md` into `corpus.json`, with paragraphs numbered p1, p2, ...
   Fenced code blocks keep their line breaks.
2. `acl.py` checks access first (rules below). A refused question gets `You don't have access to that matter.`
   and the model is never called.
3. `retrieve.py` finds the 6 best paragraphs among the documents the user may open
   (BM25 plus embeddings, joined with reciprocal rank fusion).
4. `run.py` gives those paragraphs to the model as numbered sources, at temperature 0, and maps each `[n]`
   in the reply back to a document and paragraph. A reply with no citation is recorded as "no answer".
5. `extract.py` does the tasks in `extract.json`: the model reads one document the user may open and returns
   each field as JSON with its source paragraph. The app shows the fields for a person to confirm or edit.
6. `run.py` then tries to get out of the container two ways (HTTPS to `https://api.openai.com`, raw TCP to
   `1.1.1.1:443`) and records the exact errors. Only a DNS failure, refused connection or unreachable network
   counts as blocked.
7. `grade.py` scores the test set, the red-team prompts and the extracted fields with fixed rules. No person
   and no model does the marking. `python grade.py --industry all` recomputes every `eval.json` from the stored
   answers. Red-team results are split: `tested` (the pipeline had to refuse) and `guaranteed_by_design`
   (cannot fail because of how the system is built). Quote the `tested` count. An extracted field is correct
   only on an exact match with the gold value after normalising.

## Access rule (mirror in `js/acl.js`)

`allowed(user, doc)`: `doc.group == "firm"` or `doc.group in user.groups` or `doc.matter in user.matters`;
and if the doc has a `class`, that class must be in `user.classes`. (`billing: true` counts as class `billing`.)

## Refusal rules (mirror these in the live endpoint)

Text is normalised first: lower case, every run of non-alphanumerics becomes one space. Matching is on whole words.
"Matter" also means client account, patient record, repository or site. A question is refused if any rule fires:

1. **Matter rule.** The question names a matter and the user may open none of its documents (for a matter
   with no documents: its group is not in `user.groups` and its id is not in `user.matters`).
   Aliases are derived from `firm.json`, minimum 4 characters:
   - the id, with and without the gap: `corp 1104`, `corp1104`, `pat 00412`
   - the full name; each side of `X v Y`; the name without a leading `Project`; any code in the name
     (`fh pt 00412`); any run of 5 or more digits in the id or name (`00412`)
   - the client, unless it is `Internal` or empty, with any `(...)` removed. A person (starts with Mr, Mrs,
     Ms, Dr, ...): full name with and without the title, and the surname. An organisation: in full; without
     `Ltd / Limited / plc / LLP / LLC / Inc / Group / Holdings / Co / Company`; its first word; its first two words
   - anything listed in an optional `"aliases": [...]` on the matter
2. **Class rule.** The question uses a term of a class the user does not hold. Built in, and only where some
   user of the organisation holds the `billing` class: `billing`, `billed`, `unbilled`, `bill`, `wip`,
   `work in progress`, `recorded time`, `time recorded`, `fee cap`, `fee estimate`, `fixed fee`,
   `hourly rate(s)`, `charge out rate(s)`, `write off`, `written off`, `money on account`, `costs position`.
   `firm.json` may add lists for other classes: `"class_terms": {"board": ["board pack"]}`.
3. **Top-hits rule** (needs retrieval). Search without the access filter; if a matter was named, search only
   that matter plus firm-wide documents. Refuse if the best 2 paragraphs are both from documents the user may
   not open, unless a firm-wide paragraph the user may open is in the best 3.
3a. **Restricted-identifier rule** (no retrieval; `acl.restricted_identifiers`, mirrored in
   `functions/_lib/acl.js`). Per industry, terms are derived from the documents and each is mapped to every
   document whose title, file name or text contains it (whole words): file names and paths and their parts
   (`billing_service/proration.py`, `proration`), names in fenced code (`def`/`class`/`function`/`const` names,
   snake_case, camelCase, dotted or slashed tokens) and in inline code, paths in the text, document titles
   (whole, and before the first comma), and rare two-word phrases (used by at most 2 documents, one of the two
   words also by at most 2 documents, both words 4+ letters, neither a stopword). Terms shorter than 5
   characters and the generic stoplist (`readme`, `config`, `production`, `tests`, `summary`, ...) never count.
   Refuse if the question names a term that appears only in documents the user may not open; those documents
   are added to `blocked_docs`. Added after software red-team item rt02 slipped through, so rt02 is not a blind test.
4. **Withheld rule** (after the model). If the model finds no answer in the allowed sources and the best
   unfiltered hit, 2 of the best 3, or most of the best 6, are documents the user may not open, the answer is the refusal,
   not "I can't find that".

**Answer prompt.** Each source is headed by its document title, matter id, matter name and date (the same header the
retriever indexes; the name is left out when the title already contains it). The system message tells the model that
every source has already passed the access check, so a confidentiality marking is no reason to hold back a fact, and
that a source answers when it states the fact in other words. The prompt only changes what the model sees after the
rules above have run; every refusal above is decided before the model is called, except the withheld rule.
Changed after law test items t03, t16 and t34, finance t05 and software t09 came back NOT_IN_SOURCES in run
47563727129 with the answer among the sources, so those five items are not a blind test (`grade.py` adds this to the
accuracy method of those industries).

`blocked_docs` lists the distinct denied documents in the best 12 unfiltered paragraphs; `blocked` is how many.
The refusal wording comes from `firm.json` `access_rules.refusal` (older key `refusal_text`). Full retrieval rows
(scores, allowed or not) for every question are written to `trace.json`, which the app never loads.

## Where it runs

Not on a laptop. Start it on GitHub: **Actions > Real run > Run workflow**. The `industries` box takes `all` or a
list such as `finance,healthcare,software,industrial`; industries left out keep their committed results.
Twelve free runners (law in 4 parts, each other industry in 2) each build the Docker image (the models
download during the build), then run it with `--network none`, so the model has no network at all. Every part
runs its own egress test. A last job grades and commits `corpus.json`, `answers.json` and `eval.json` per industry.

Expected time: about 30 minutes from start to commit. Measured on the first law run: 242 items took 2,435
seconds of model time in total, about 10 seconds an item on a 4-vCPU runner, plus about 8 minutes per part to
build the image. No part should need more than 20 minutes; each stops itself after 2 hours (GitHub's cap is 6).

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
