"""Build data/<industry>/corpus.json from data/<industry>/docs/*.md.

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

from industry import add_arguments, resolve

FIRM_WIDE = "firm"
REQUIRED = ("id", "title", "type", "group", "date", "author", "label")
FRONT_MATTER = re.compile(r"\A---\s*\n(.*?)\n---\s*\n?(.*)\Z", re.S)


class CorpusError(ValueError):
    """A document does not follow SPEC.md."""


def _plain(value):
    """YAML turns dates into date objects; the corpus keeps plain strings."""
    if isinstance(value, (dt.date, dt.datetime)):
        return value.isoformat()
    return value


def _blocks(body: str) -> list[str]:
    """Split on blank lines, but never inside a ``` code fence."""
    blocks, current, in_fence = [], [], False
    for line in body.split("\n"):
        if line.strip().startswith("```"):
            in_fence = not in_fence
        if not line.strip() and not in_fence:
            blocks.append("\n".join(current))
            current = []
        else:
            current.append(line)
    blocks.append("\n".join(current))
    return blocks


def _tidy(block: str) -> str:
    """Prose becomes one line. A block with a code fence keeps its line breaks."""
    if "```" in block:
        return "\n".join(line.rstrip() for line in block.split("\n")).strip()
    return re.sub(r"\s+", " ", block).strip()


def split_paragraphs(body: str) -> list[dict]:
    blocks = [_tidy(b) for b in _blocks(body)]
    return [{"id": f"p{i}", "text": text} for i, text in enumerate([b for b in blocks if b], 1)]


def parse_doc(text: str, filename: str, groups: set | None = None) -> dict:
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
    if groups is not None and meta["group"] not in groups | {FIRM_WIDE}:
        raise CorpusError(f"{filename}: unknown group '{meta['group']}'")
    if meta["group"] != FIRM_WIDE and not meta.get("matter"):
        raise CorpusError(f"{filename}: a non firm-wide document needs a matter")
    paragraphs = split_paragraphs(match.group(2))
    if not paragraphs:
        raise CorpusError(f"{filename}: no paragraphs")
    return {**meta, "paragraphs": paragraphs}


def build_corpus(docs_dir: Path, firm: dict | None = None) -> dict:
    """firm (firm.json) supplies the valid group and matter ids; without it only the shape is checked."""
    files = sorted(Path(docs_dir).glob("*.md"))
    if not files:
        raise CorpusError(f"no .md files in {docs_dir}")
    groups = {g["id"] for g in firm["groups"]} if firm else None
    docs = [parse_doc(f.read_text(encoding="utf-8"), f.name, groups) for f in files]
    if firm:
        matters = {m["id"] for m in firm["matters"]}
        strays = sorted({f"{d['id']} ({d['matter']})" for d in docs if d.get("matter") and d["matter"] not in matters})
        if strays:
            raise CorpusError(f"matter not in firm.json: {', '.join(strays)}")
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
    parser = argparse.ArgumentParser(description=__doc__)
    add_arguments(parser)
    args = parser.parse_args(argv)
    for industry in resolve(args.industry, args.data_root):
        folder = args.data_root / industry
        try:
            corpus = build_corpus(folder / "docs", json.loads((folder / "firm.json").read_text(encoding="utf-8")))
        except CorpusError as err:
            print(f"{industry}: corpus error: {err}", file=sys.stderr)
            return 1
        write_json(folder / "corpus.json", corpus)
        print(f"{industry}: {corpus['n_docs']} docs, {corpus['n_paragraphs']} paragraphs -> {folder / 'corpus.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
