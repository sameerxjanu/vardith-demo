# Live answers: `/api/ask` on Cloudflare Pages Functions

The static demo plays recorded answers. This function answers free questions live, over the same
synthetic documents, with the same access rule. It runs in the same Pages project as the site.

## What it does

`POST /api/ask` with `{ "question": "...", "role": "<user id>", "industry": "law|finance|healthcare|software|industrial", "session": "optional-id" }`

One engine, five organisations. `industry` must be an id in `data/industries.json` (left out, it means the
first one, law); anything else is `400`. That industry's `data/<id>/firm.json` and `corpus.json` are fetched
from the site's static files and indexed on first use, then kept in memory, so nothing is bundled: the
function is 112 KB (Workers limit: 64 MiB). An industry that is listed but not built yet gives `503`
`unavailable`, and the client falls back.

Access rule (SPEC v2): the group or matter rule from `js/acl.js` must pass, and a document with a `class`
needs that class in `user.classes` (law's `billing: true` counts as class `billing`). Matter names come
from each industry's `firm.json`.

1. Rate limit per IP (IPv6 by /64): 6 a minute, 40 a day. Model calls from all visitors together are capped
   at 30 a minute and 1,500 a day per isolate. Over a limit: `429` JSON with `Retry-After`.
2. Request checks: `Origin` (or, without it, `Referer`) must be this site, else `403`. `Content-Type` must be
   `application/json`, else `415`. The body is read up to 2 KB and no further, else `413`.
3. Validate: role must be a user in that industry's `firm.json`, question 3 to 300 characters. Otherwise `400` JSON.
4. Matter check: a question that names a matter the role may not open (id, project name, either side of
   "X v Y", client or its leading words, as in `stack/acl.py`; or a proper noun only that matter's documents
   use) gets that industry's refusal from `firm.json` `access_rules.refusal` (law: `You don't have access to
   that matter.`, which is also the fallback). The model is not called.
5. Billing check, as in `stack/acl.py`, where the organisation has billing documents: without the billing
   class, any question that uses a billing term is refused, whether or not it names a matter.
6. Topic gate: when no matter is named and the best paragraph covers under 30% of the question's BM25 idf
   weight, the reply says the demo only covers Hartwell & Rowe's synthetic documents. The model is not called.
7. Retrieval: BM25 (MiniSearch) over `data/corpus.json` paragraphs, filtered by the access rule before
   the model sees any text. The request is refused when the best two hits are both denied and no allowed
   firm-wide paragraph ranks in the best four (the `stack/acl.py` rule), or when the best denied paragraph
   outscores the best allowed one and the question is not a firm question. For a named matter the user
   may open, it is refused when the best paragraph is in a class they lack (holdings, clinical, security...)
   and covers clearly more of the question than anything they may open.
8. The model gets the top 5 allowed paragraphs as numbered sources, each headed by its title, matter id, matter name
   and date (`functions/_lib/prompt.js`, same words as `stack/run.py`): temperature 0, 220 output tokens, UK
   English, citations as `[n]`. No citation, no answer: tokens are held until the text cites a real source.
   A reply that never does, or says `NOT_IN_SOURCES`, becomes `no_answer` and is not shown.

The reply is `text/event-stream`:

| event | data |
|---|---|
| `token` | `{ text }` |
| `citations` | `{ citations: [{ n, doc, para, score }], sources: [...] }` (`citations` are the ones the answer used) |
| `audit` | `{ time, industry, role, question, docs, result: "allowed"\|"refused", blocked, mode: "LIVE" }` |
| `done` | `{ status: "answered"\|"refused"\|"off_topic"\|"no_answer", text, latency_ms, model }` (`text` is final: invalid `[n]` removed; show it in place of the streamed tokens) |
| `error` | `{ code: "unavailable", message }` when the model call fails or the daily allocation is used up. No `done` follows; the client falls back to recorded answers. |

`GET /api/health` returns `{ ok, model }`. `ok` is false when the AI binding is missing.

Each request writes one JSON line to the log: time, role, result, documents, latency and a masked IP
(`203.0.x.x`). The question and the full IP are not logged.

## Files

```
functions/api/ask.js, health.js   routes
functions/_lib/handler.js         request flow and event stream
functions/_lib/pipeline.js        matter check, billing check, topic gate, filtered retrieval
functions/_lib/acl.js             imports allowed() from js/acl.js; matter names follow stack/acl.py
functions/_lib/retrieve.js        tokeniser, MiniSearch BM25 index, coverage, matter proper nouns
functions/_lib/prompt.js          prompt and citation mapping (wording from stack/run.py)
functions/_lib/validate.js, ratelimit.js, sse.js, data.js, config.js
functions/_tests/                 node:test suites
```

Reused, not rebuilt: the access rule is `js/acl.js` itself. BM25 is the MiniSearch copy at
`js/vendor/minisearch.js` (MIT, licence beside it). `firm.json` and `corpus.json` are read from the
site's own static files at run time, so the function always matches the deployed data.

## Model and free-plan limits (checked 5 December 2026)

- Model: `@cf/ibm-granite/granite-4.0-h-micro`, set in `wrangler.toml` as `AI_MODEL`. It is a small
  instruct model that IBM lists for RAG, has no reasoning mode to eat the output budget, and is the
  cheapest text model in the catalogue: 1,542 neurons per million input tokens and 10,158 per million
  output tokens. One answer costs about 4 neurons, so the free allocation covers roughly 2,000 answers a day.
  https://developers.cloudflare.com/workers-ai/models/granite-4.0-h-micro/
- Free allocation: 10,000 neurons a day on Workers Free, reset at 00:00 UTC. Past it, calls fail with an
  error and nothing is billed. https://developers.cloudflare.com/workers-ai/platform/pricing/
- The 28 July 2026 change moved only the heavy models (Kimi K2.6, Kimi K2.7 Code, GLM-5.2, and later a few
  more) to Workers Paid. Granite is not among them.
  https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/
- `@cf/meta/llama-3.1-8b-instruct-fp8-fast` is no longer in the catalogue. Stronger free alternatives if
  answers need it: `@cf/qwen/qwen3-30b-a3b-fp8` or `@cf/google/gemma-4-26b-a4b-it` (both have a reasoning
  mode; test before switching). The stream reader accepts both the `response` and the OpenAI-style shape.
- Pages Functions accept the `[ai]` binding in `wrangler.toml`, one per project.
  https://developers.cloudflare.com/pages/functions/wrangler-configuration/
- The Rate Limiting binding is a Workers feature and is not among the bindings Pages Functions support,
  so the limits here are kept in memory per isolate. They are best effort: isolates do not share counts.
  The daily neuron cap is the hard stop: no charge, the client falls back to recorded answers.
  https://developers.cloudflare.com/pages/functions/bindings/

## Tuning and parity

`TOPIC_MIN_COVERAGE` (0.3), `DENY_RATIO` (1), `FIRM_HIT_SHARE` (0.5) and `CLOSED_CLASS_MARGIN` (0.2) live
in `_lib/config.js`. For all five industries, the main wording of every `questions.json` item refuses
exactly where `expect` says, for every role, and no denied paragraph ever reaches the model;
`_tests/data.test.js` fails otherwise. Counting every paraphrase and `testset.json` as well:

| industry | decisions that match |
|---|---|
| law | 636 of 644 |
| finance | 168 of 171 |
| healthcare | 153 of 159 |
| software | 166 of 168 |
| industrial | 168 of 168 |

Most misses are short paraphrases that stop at the topic gate ("Appointment lengths", "Lockout
procedure"); the app matches those to the recorded bank before it calls this endpoint. The rest:
"How long is the CMC bundle?" (two matters have one), "Who can see billing notes?" (the "billing" term, as
in `stack/acl.py`), "Trainee hours on Baskerville" (no billing term), and "Billing service review rule"
(names the billing-service repository, which support and the contractor may not open).

## Run and deploy

```
npm install          # wrangler only
npm test             # 49 tests, including parity on the real data of all five industries; stubbed AI binding, no Cloudflare account needed
npm run build        # tools/build-public.sh: copies the served files into public/ and writes _headers
npm run dev          # build, then local site and functions; a logged-in wrangler makes real Workers AI calls
npm run deploy       # build, then wrangler pages deploy public --project-name vardith-demo
```

One time, before the first deploy: `npx wrangler login`, then
`npx wrangler pages project create vardith-demo --production-branch main`.

Run `npm run deploy` from the product-demo root: wrangler takes the static files from `public/` and the
functions from `./functions` in the current folder. `public/` holds only `index.html`, `css`, `js`,
`fonts`, `assets`, `evidence` and `data`, plus `_headers` (CSP limited to the site itself, `nosniff`,
no framing, referrer policy). `stack/`, `tools/`, `SPEC.md` and the package files are not uploaded.
