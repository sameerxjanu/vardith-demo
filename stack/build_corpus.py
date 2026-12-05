"""Build data/corpus.json from data/docs/*.md.

Each document is YAML front matter plus paragraphs separated by blank lines.
Paragraphs are numbered p1..pn in file order; one paragraph is one citation unit.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
from pathlib import Path

import yaml

GROUPS = {"corp", "lit", "emp", "firm"}
REQUIRED = ("id", "title", "type", "group", "date", "author", "label")
FRONT_MATTER = re.compile(r"\A---\s*\n(.*?)\n---\s*\n?(.*)\Z", re.S)


class CorpusError(ValueError):
    """A document does not follow SPEC.md."""


def _plain(value):
    """YAML turns dates into date objects; the corpus keeps plain strings."""
    if isinstance(value, (dt.date, dt.datetime)):
        return value.isoformat()
    return value


def split_paragraphs(body: str) -> list[dict]:
    blocks = [re.sub(r"\s+", " ", b).strip() for b in re.split(r"\n\s*\n", body)]
    return [{"id": f"p{i}", "text": text} for i, text in enumerate([b for b in blocks if b], 1)]


def parse_doc(text: str, filename: str) -> dict:
    match = FRONT_MATTER.match(text.replace("\r\n", "\n"))
    if not match:
        raise CorpusError(f"{filename}: no YAML front matter")
    meta = yaml.safe_load(match.group(1)) or {}
    if not isinstance(meta, dict):
        raise CorpusError(f"{filename}: front matter is not a mapping")
    meta = {key: _plain(value) for key, value in meta.items()}
    missing = [key for key in REQUIRED if not meta.get(key)]
    if missing:
        raise CorpusError(f"{filename}: missing {', '.join(missing)}")
    if meta["id"] != Path(filename).stem:
        raise CorpusError(f"{filename}: id '{meta['id']}' does not equal the filename")
    if meta["group"] not in GROUPS:
        raise CorpusError(f"{filename}: unknown group '{meta['group']}'")
    if meta["group"] != "firm" and not meta.get("matter"):
        raise CorpusError(f"{filename}: a non firm-wide document needs a matter")
    paragraphs = split_paragraphs(match.group(2))
    if not paragraphs:
        raise CorpusError(f"{filename}: no paragraphs")
    return {**meta, "paragraphs": paragraphs}


def build_corpus(docs_dir: Path) -> dict:
    files = sorted(Path(docs_dir).glob("*.md"))
    if not files:
        raise CorpusError(f"no .md files in {docs_dir}")
    docs = [parse_doc(f.read_text(encoding="utf-8"), f.name) for f in files]
    return {
        "label": "SYNTHETIC DEMO DATA",
        "n_docs": len(docs),
        "n_paragraphs": sum(len(d["paragraphs"]) for d in docs),
        "docs": docs,
    }


def write_json(path: Path, payload) -> None:
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def main(argv=None) -> int:
    here = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--docs", type=Path, default=here.parent / "data" / "docs")
    parser.add_argument("--out", type=Path, default=here.parent / "data" / "corpus.json")
    args = parser.parse_args(argv)
    try:
        corpus = build_corpus(args.docs)
    except CorpusError as err:
        print(f"corpus error: {err}", file=sys.stderr)
        return 1
    write_json(args.out, corpus)
    print(f"{corpus['n_docs']} docs, {corpus['n_paragraphs']} paragraphs -> {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
