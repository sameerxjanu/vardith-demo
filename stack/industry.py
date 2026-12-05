"""Where each industry's files live: data/<id>/ (see SPEC.md, v2). Standard library only."""
from __future__ import annotations

import json
from pathlib import Path

DATA_ROOT = Path(__file__).resolve().parent.parent / "data"


def list_industries(data_root: Path) -> list[str]:
    """Ids in the order of data/industries.json, else every folder that has a firm.json."""
    index = Path(data_root) / "industries.json"
    if index.exists():
        ids = [entry["id"] for entry in json.loads(index.read_text(encoding="utf-8"))]
    else:
        ids = sorted(p.name for p in Path(data_root).iterdir() if p.is_dir())
    return [i for i in ids if (Path(data_root) / i / "firm.json").exists()]


def resolve(selection: str, data_root: Path) -> list[str]:
    """'all', one id, or a comma-separated list of ids."""
    known = list_industries(data_root)
    if selection == "all":
        return known
    chosen = [s.strip() for s in selection.split(",") if s.strip()]
    unknown = [c for c in chosen if c not in known]
    if unknown or not chosen:
        raise SystemExit(f"unknown industry {unknown or selection!r}; found {known} in {data_root}")
    return chosen


def add_arguments(parser) -> None:
    parser.add_argument("--industry", default="all", help="industry id, comma-separated ids, or 'all'")
    parser.add_argument("--data-root", type=Path, default=DATA_ROOT, help="folder that holds <industry>/")
