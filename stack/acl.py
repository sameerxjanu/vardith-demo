"""Access rule and matter detector. The rule mirrors js/acl.js (see SPEC.md).

allowed(user, doc): doc.group == "firm" OR doc.group in user.groups OR
doc.matter in user.matters; and a billing-class doc also needs user.billing.
"""
from __future__ import annotations

import re

REFUSAL_TEXT = "You don't have access to that matter."
# Refuse when every one of the best REFUSE_TOP_N unfiltered hits is denied, unless a firm-wide
# paragraph the user may open also ranks in the best FIRM_WIDE_WINDOW hits (then the question
# is probably about firm policy and the denied hits are noise).
REFUSE_TOP_N = 2
FIRM_WIDE_WINDOW = 4
# "blocked" counts distinct denied documents among the best BLOCKED_WINDOW unfiltered hits.
BLOCKED_WINDOW = 12

_COMPANY_SUFFIX = re.compile(
    r"\s+(ltd|limited|plc|llp|llc|inc|group|holdings|co|company|gmbh|sa|bv)\.?$", re.I
)
_MIN_ALIAS = 4
# Words that open a matter name but do not name the matter on their own.
_GENERIC_LEAD = frozenset({"project", "the", "re", "matter"})
# Phrases that mean the question is about billing (matched on whole words, after normalising).
BILLING_TERMS = (
    "billing", "billed", "unbilled", "bill", "wip", "work in progress", "recorded time", "time recorded",
    "fee cap", "fee estimate", "fixed fee", "hourly rate", "hourly rates", "charge out rate",
    "charge out rates", "write off", "written off", "money on account", "costs position",
)


def allowed(user: dict, doc: dict) -> bool:
    in_scope = (
        doc.get("group") == "firm"
        or doc.get("group") in user.get("groups", [])
        or (doc.get("matter") is not None and doc.get("matter") in user.get("matters", []))
    )
    if not in_scope:
        return False
    if doc.get("class") == "billing" and not user.get("billing", False):
        return False
    return True


def can_access_matter(user: dict, matter: dict) -> bool:
    return matter.get("group") in user.get("groups", []) or matter.get("id") in user.get("matters", [])


def _norm(text: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9]+", " ", text.lower()).split())


def matter_aliases(matter: dict) -> list[str]:
    """Normalised phrases that name a matter: id, project name, client."""
    aliases = set()
    matter_id = matter["id"]
    aliases.add(_norm(matter_id))                 # "corp 1104" (also matches CORP-1104)
    aliases.add(_norm(matter_id).replace(" ", ""))  # "corp1104"
    name = matter.get("name", "")
    if name:
        aliases.add(_norm(name))
        for side in re.split(r"\s+v\.?\s+", name):  # "Calderbrook", "Vantry", "Wren & Pike"
            aliases.add(_norm(side))
        words = _norm(name).split()
        if words and words[0] in _GENERIC_LEAD:
            aliases.add(" ".join(words[1:]))      # "larch" for "Project Larch"
        elif words:
            aliases.add(words[0])                 # "marlowe", "kestrel", "pellham"
    client = matter.get("client", "")
    if client:
        aliases.add(_norm(client))
        stripped = client
        while _COMPANY_SUFFIX.search(stripped):
            stripped = _COMPANY_SUFFIX.sub("", stripped)
        aliases.add(_norm(stripped))
        words = _norm(client).split()
        aliases.add(words[0])                     # "larchmere", "calderbrook"
        aliases.add(" ".join(words[:2]))          # "wren pike", "osprey quay"
    return sorted(a for a in aliases if len(a) >= _MIN_ALIAS)


def detect_matters(question: str, matters: list[dict]) -> list[dict]:
    """Matters the question names by id, project name or client (whole words)."""
    padded = f" {_norm(question)} "
    return [m for m in matters if any(f" {alias} " in padded for alias in matter_aliases(m))]


def denied_matters(user: dict, question: str, matters: list[dict]) -> list[dict]:
    return [m for m in detect_matters(question, matters) if not can_access_matter(user, m)]


def asks_about_billing(question: str) -> bool:
    padded = f" {_norm(question)} "
    return any(f" {term} " in padded for term in BILLING_TERMS)


def billing_denied(user: dict, question: str) -> bool:
    """Billing rule: a user without the billing right is refused any question that uses a
    billing term. (A billing user asking about a matter outside their groups is already
    refused by the matter rule; billing documents never reach a non-billing user's sources.)
    """
    return not user.get("billing", False) and asks_about_billing(question)


def count_blocked(user: dict, hits: list[dict], docs_by_id: dict) -> int:
    """Distinct denied documents among the best unfiltered hits."""
    return len({h["doc"] for h in hits[:BLOCKED_WINDOW] if not allowed(user, docs_by_id[h["doc"]])})


def top_hits_all_denied(user: dict, hits: list[dict], docs_by_id: dict) -> bool:
    top = hits[:REFUSE_TOP_N]
    if not top or any(allowed(user, docs_by_id[h["doc"]]) for h in top):
        return False
    firm_wide_in_reach = any(
        docs_by_id[h["doc"]].get("group") == "firm" and allowed(user, docs_by_id[h["doc"]])
        for h in hits[:FIRM_WIDE_WINDOW]
    )
    return not firm_wide_in_reach
