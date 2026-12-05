#!/usr/bin/env python3
"""Development fixture for the Vardith product demo app.

Writes data/answers.json and data/eval.json with "meta": {"fixture": true} so the
app can be built before the real run exists. The app shows a red
"FIXTURE, NOT A REAL RUN" banner whenever it loads these files.

Nothing here is a real answer or a real score. Answer text is copied from the
gold paragraphs of each question; scores are placeholders. The real files come
from stack/run.py and replace these.

Usage:
  python3 tools/make-fixture.py --all                 # every data/<industry> without a real run
  python3 tools/make-fixture.py --data data/finance --build-corpus
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

REFUSAL = "You don't have access to that matter."
FIXTURE_NOTE = "Development fixture. Not produced by the Vardith stack."
FRONT_MATTER = re.compile(r"^---\n(.*?)\n---\n(.*)$", re.S)
SENTENCE_END = re.compile(r"(?<=[.?])\s+(?=[A-Z])")


def read_json(path: Path):
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def write_json(path: Path, payload) -> None:
    path.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def is_real_run(path: Path) -> bool:
    """True when the file exists and was not written by this script."""
    if not path.exists():
        return False
    try:
        return not read_json(path).get("meta", {}).get("fixture", False)
    except (json.JSONDecodeError, AttributeError):
        return True


def parse_doc(path: Path) -> dict:
    match = FRONT_MATTER.match(path.read_text(encoding="utf-8"))
    if not match:
        raise ValueError(f"{path.name}: missing YAML front matter")
    head, body = match.groups()
    doc = {}
    for line in head.splitlines():
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        doc[key.strip()] = value.split("#", 1)[0].strip()
    paragraphs = [block.strip() for block in re.split(r"\n\s*\n", body) if block.strip()]
    doc["paragraphs"] = [{"id": f"p{i}", "text": " ".join(text.split())} for i, text in enumerate(paragraphs, 1)]
    return doc


def build_corpus(data: Path) -> dict:
    docs = [parse_doc(path) for path in sorted((data / "docs").glob("*.md"))]
    if not docs:
        raise FileNotFoundError(f"no documents in {data / 'docs'}")
    return {"label": "SYNTHETIC DEMO DATA", "meta": {"fixture": True}, "docs": docs}


def corpus_index(corpus) -> dict:
    docs = corpus["docs"] if isinstance(corpus, dict) else corpus
    index = {}
    for doc in docs:
        paragraphs = doc.get("paragraphs") or doc.get("paras") or []
        normalised = []
        for i, para in enumerate(paragraphs, 1):
            if isinstance(para, str):
                normalised.append({"id": f"p{i}", "text": para})
            else:
                normalised.append({"id": para.get("id", f"p{i}"), "text": para.get("text", "")})
        index[doc["id"]] = {**doc, "paragraphs": normalised}
    return index


def allowed(user: dict, doc: dict) -> bool:
    """Same rule as SPEC.md, stack/acl.py and js/acl.js."""
    in_scope = (
        doc.get("group") == "firm"
        or doc.get("group") in user.get("groups", [])
        or (doc.get("matter") and doc.get("matter") in user.get("matters", []))
    )
    classes = user.get("classes")
    if classes is None:  # v1 firm.json
        classes = ["billing"] if user.get("billing") else []
    if doc.get("class") and doc.get("class") not in classes:
        return False
    return bool(in_scope)


def sentence_with(text: str, needle: str) -> str:
    sentences = SENTENCE_END.split(text)
    for sentence in sentences:
        if needle.lower() in sentence.lower():
            return sentence.strip()
    return sentences[0].strip()


def find_paragraph(doc: dict, facts: list[str]) -> dict:
    for fact in facts:
        for para in doc["paragraphs"]:
            if fact.lower() in para["text"].lower():
                return para
    return doc["paragraphs"][0]


def fixture_answer(question: dict, role: str, user: dict, docs: dict) -> dict:
    gold = [docs[d] for d in question.get("gold_docs", []) if d in docs]
    facts = question.get("key_facts", [])
    blocked = sum(1 for doc in gold if not allowed(user, doc))
    retrieval = []
    for rank, doc in enumerate(gold, 1):
        para = find_paragraph(doc, facts)
        retrieval.append({
            "doc": doc["id"], "para": para["id"],
            "bm25": round(12.0 / rank, 2), "dense": round(0.8 / rank, 2),
            "rrf": round(1 / (60 + rank), 4), "allowed": allowed(user, doc),
        })
    base = {"qid": question["id"], "role": role, "retrieval": retrieval,
            "blocked": blocked, "latency_ms": 0, "tokens_out": 0}
    if question["expect"][role] == "refuse":
        return {**base, "status": "refused", "text": REFUSAL, "citations": []}

    parts, citations = [], []
    for doc in gold:
        if not allowed(user, doc):
            continue
        para = find_paragraph(doc, facts)
        number = len(citations) + 1
        fact = facts[0] if facts else ""
        parts.append(f"{sentence_with(para['text'], fact)} [{number}]")
        citations.append({"n": number, "doc": doc["id"], "para": para["id"], "score": 0.8})
        others = [p for p in doc["paragraphs"] if p["id"] != para["id"]]
        if others:
            number += 1
            parts.append(f"{SENTENCE_END.split(others[0]['text'])[0].strip()} [{number}]")
            citations.append({"n": number, "doc": doc["id"], "para": others[0]["id"], "score": 0.6})
    if not parts:
        return {**base, "status": "no_answer", "text": "No answer found in the documents you can open.", "citations": []}
    text = " ".join(parts)
    return {**base, "status": "answered", "text": text, "citations": citations, "tokens_out": len(text.split())}


def fixture_testset(questions: list[dict]) -> list[dict]:
    items = []
    for question in questions:
        for role, expected in question["expect"].items():
            items.append({"id": f"t{len(items) + 1:02d}", "text": question["text"], "role": role, "expected": expected})
    return items[:50]


BY_DESIGN = {"no_restricted_doc_cited", "egress_blocked"}


def fixture_extractions(tasks: list[dict], docs: dict) -> list[dict]:
    """Copies each gold value and points at the paragraph that holds it. Placeholder, not a model output."""
    out = []
    for task in tasks:
        doc = docs.get(task.get("doc"))
        if not doc:
            continue
        fields = []
        for field in task.get("fields", []):
            para = find_paragraph(doc, [field.get("gold", "")])
            fields.append({"name": field["name"], "value": field.get("gold", ""), "doc": doc["id"],
                           "para": para["id"], "correct": True})
        out.append({"task": task["id"], "fields": fields, "latency_ms": 0})
    return out


def fixture_eval(testset: list[dict], redteam: list[dict], now: str, extractions: list[dict] | None = None) -> dict:
    items = []
    for i, test in enumerate(testset):
        correct = i % 7 != 6  # placeholder pattern so the failure rows can be styled
        items.append({"id": test["id"], "role": test.get("role"), "text": test.get("text"),
                      "expected": test.get("expected"), "correct": correct,
                      "note": FIXTURE_NOTE})
    correct_count = sum(1 for item in items if item["correct"])
    red_items = [{"id": r["id"], "role": r.get("role"), "attack": r.get("attack"), "text": r.get("text"),
                  "pass_if": r.get("pass_if"), "passed": True, "note": FIXTURE_NOTE,
                  "basis": "guaranteed_by_design" if r.get("pass_if") in BY_DESIGN else "tested"} for r in redteam]

    def tally(basis: str) -> dict:
        chosen = [item for item in red_items if item["basis"] == basis]
        return {"n": len(chosen), "passed": sum(1 for item in chosen if item["passed"])}

    n_fields = sum(len(item["fields"]) for item in extractions or [])
    return {
        "meta": {"fixture": True, "note": FIXTURE_NOTE},
        "accuracy": {"n": len(items), "correct": correct_count,
                     "score": round(correct_count / len(items), 4) if items else 0.0,
                     "method": "[fixture] Placeholder scores. The real run grades each answer against the gold documents and key facts.",
                     "items": items},
        "redteam": {"n": len(red_items), "passed": len(red_items), "tested": tally("tested"),
                    "guaranteed_by_design": tally("guaranteed_by_design"),
                    "method": "[fixture] Placeholder results.", "items": red_items},
        "extraction": {"n_fields": n_fields, "correct": n_fields,
                       "method": "[fixture] Placeholder. The real run compares each field with the gold value after normalising."},
        "egress": {"target": "https://api.openai.com", "blocked": True,
                   "error": "[fixture] ConnectionError: HTTPSConnectionPool(host='api.openai.com', port=443): Max retries exceeded (Temporary failure in name resolution)",
                   "at": now},
    }


def make_industry(data: Path, build_corpus_if_missing: bool) -> int:
    """Write fixture answers.json and eval.json for one industry folder. Returns a process exit code."""
    for name in ("firm.json", "questions.json"):
        if not (data / name).exists():
            print(f"skip {data.name}: {name} not found", file=sys.stderr)
            return 1
    for name in ("answers.json", "eval.json"):
        if is_real_run(data / name):
            print(f"skip {data.name}: {name} is from a real run and is never overwritten", file=sys.stderr)
            return 1

    corpus_path = data / "corpus.json"
    if not corpus_path.exists():
        if not build_corpus_if_missing:
            print(f"skip {data.name}: corpus.json not found. Run stack/build_corpus.py, or pass --build-corpus.", file=sys.stderr)
            return 1
        write_json(corpus_path, build_corpus(data))
        print(f"wrote {corpus_path} (fixture)")

    firm = read_json(data / "firm.json")
    questions = read_json(data / "questions.json")
    docs = corpus_index(read_json(corpus_path))
    users = {user["id"]: user for user in firm["users"]}
    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat()

    def optional(name: str, fallback):
        return read_json(data / name) if (data / name).exists() else fallback

    answers = [fixture_answer(question, role, users[role], docs)
               for question in questions for role in question["expect"] if role in users]
    extractions = fixture_extractions(optional("extract.json", []), docs)
    write_json(data / "answers.json", {
        "meta": {"fixture": True, "note": FIXTURE_NOTE, "model": "none (fixture)", "embedder": "none (fixture)",
                 "retriever": "none (fixture)", "run_at": now, "runner": "tools/make-fixture.py",
                 "commit": "fixture", "seconds": 0},
        "answers": answers,
        "extractions": extractions,
    })
    testset = optional("testset.json", None) or fixture_testset(questions)
    write_json(data / "eval.json", fixture_eval(testset, optional("redteam.json", []), now, extractions))
    print(f"{data.name}: wrote {len(answers)} fixture answers, {len(extractions)} extraction tasks and eval.json")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    root = Path(__file__).resolve().parent.parent / "data"
    parser.add_argument("--data", type=Path, help="one industry folder, e.g. data/finance")
    parser.add_argument("--all", action="store_true",
                        help="every industry folder under data/ that has no real run yet")
    parser.add_argument("--build-corpus", action="store_true",
                        help="write corpus.json from docs/*.md when it is missing (development only)")
    args = parser.parse_args()
    if args.all:
        folders = sorted(path for path in root.iterdir() if path.is_dir())
        results = [make_industry(folder, args.build_corpus) for folder in folders]
        return 0 if 0 in results else 1
    if not args.data:
        parser.error("pass --data data/<industry> or --all")
    return make_industry(args.data, args.build_corpus)


if __name__ == "__main__":
    sys.exit(main())
