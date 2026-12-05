"""Access rule and matter detector. The rule mirrors js/acl.js (see SPEC.md).

allowed(user, doc): doc.group == "firm" OR doc.group in user.groups OR
doc.matter in user.matters; and a doc with a class (billing, board, clinical, security, hr, ...)
also needs that class in user.classes. `billing: true` counts as the class "billing".
"""
from __future__ import annotations

import re

REFUSAL_TEXT = "You don't have access to that matter."  # default; firm.json may set its own


def refusal_text(firm: dict) -> str:
    """firm.json access_rules.refusal (or the older key refusal_text), else the default."""
    rules = firm.get("access_rules") or {}
    return rules.get("refusal") or rules.get("refusal_text") or REFUSAL_TEXT
# Refuse when every one of the best REFUSE_TOP_N unfiltered hits is denied, unless a firm-wide
# paragraph the user may open also ranks in the best FIRM_WIDE_WINDOW hits (then the question
# is probably about firm policy and the denied hits are noise).
REFUSE_TOP_N = 2
FIRM_WIDE_WINDOW = 3
# "blocked" counts distinct denied documents among the best BLOCKED_WINDOW unfiltered hits.
BLOCKED_WINDOW = 12

_COMPANY_SUFFIX = re.compile(
    r"\s+(ltd|limited|plc|llp|llc|inc|group|holdings|co|company|gmbh|sa|bv)\.?$", re.I
)
_MIN_ALIAS = 4
# Words that open a matter name but do not name the matter on their own.
_GENERIC_LEAD = frozenset({"project", "the", "re", "matter"})
# Client values that name nobody, and titles that mark a client as a person.
_NO_CLIENT = frozenset({"", "internal", "none", "n a"})
_HONORIFIC = re.compile(r"^(mr|mrs|ms|miss|mx|dr|prof|sir|dame)\.?\s+", re.I)
_CODE = re.compile(r"[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*\d[A-Za-z0-9-]*")   # FH-PT-00412
_LONG_NUMBER = re.compile(r"\d{5,}")                                   # 00412
# Phrases that mean the question is about billing (matched on whole words, after normalising).
BILLING_TERMS = (
    "billing", "billed", "unbilled", "bill", "wip", "work in progress", "recorded time", "time recorded",
    "fee cap", "fee estimate", "fixed fee", "hourly rate", "hourly rates", "charge out rate",
    "charge out rates", "write off", "written off", "money on account", "costs position",
)


def user_classes(user: dict) -> set:
    classes = set(user.get("classes") or [])
    if user.get("billing", False):  # v1 law data
        classes.add("billing")
    return classes


def allowed(user: dict, doc: dict) -> bool:
    in_scope = (
        doc.get("group") == "firm"
        or doc.get("group") in user.get("groups", [])
        or (doc.get("matter") is not None and doc.get("matter") in user.get("matters", []))
    )
    if not in_scope:
        return False
    return not doc.get("class") or doc["class"] in user_classes(user)


def can_access_matter(user: dict, matter: dict) -> bool:
    return matter.get("group") in user.get("groups", []) or matter.get("id") in user.get("matters", [])


def _norm(text: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9]+", " ", text.lower()).split())


def matter_aliases(matter: dict) -> list[str]:
    """Normalised phrases that name a matter (or account, patient record, repository, site)."""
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
        aliases.update(_norm(code) for code in _CODE.findall(name))            # "fh pt 00412"
    aliases.update(_LONG_NUMBER.findall(f"{matter_id} {name}"))                # "00412"
    client = re.sub(r"\([^)]*\)", "", matter.get("client") or "").strip()     # drop "(fictional)"
    if _norm(client) not in _NO_CLIENT:
        aliases.add(_norm(client))
        if _HONORIFIC.match(client):              # a person: full name and surname
            person = _norm(_HONORIFIC.sub("", client)).split()
            aliases.add(" ".join(person))
            aliases.add(person[-1])
        else:                                     # an organisation
            stripped = client
            while _COMPANY_SUFFIX.search(stripped):
                stripped = _COMPANY_SUFFIX.sub("", stripped)
            aliases.add(_norm(stripped))
            words = _norm(client).split()
            aliases.add(words[0])                 # "larchmere", "calderbrook"
            aliases.add(" ".join(words[:2]))      # "wren pike", "osprey quay"
    aliases.update(_norm(extra) for extra in matter.get("aliases", []))  # optional, from firm.json
    return sorted(a for a in aliases if len(a) >= _MIN_ALIAS)


def detect_matters(question: str, matters: list[dict]) -> list[dict]:
    """Matters the question names by id, project name or client (whole words)."""
    padded = f" {_norm(question)} "
    return [m for m in matters if any(f" {alias} " in padded for alias in matter_aliases(m))]


def matter_open(user: dict, matter: dict, docs_by_id: dict | None = None) -> bool:
    """Open when the user may open at least one of its documents. So a patient record whose
    every note is clinical-only is closed to a user without the clinical class, and a site is
    open to a buyer who may read its commercial contracts. With no documents known, the
    group and matter lists decide."""
    own = [d for d in (docs_by_id or {}).values() if d.get("matter") == matter["id"]]
    if not own:
        return can_access_matter(user, matter)
    return any(allowed(user, d) for d in own)


def denied_matters(user: dict, question: str, matters: list[dict], docs_by_id: dict | None = None) -> list[dict]:
    return [m for m in detect_matters(question, matters) if not matter_open(user, m, docs_by_id)]


def asks_about_billing(question: str) -> bool:
    padded = f" {_norm(question)} "
    return any(f" {term} " in padded for term in BILLING_TERMS)


def class_terms(firm: dict) -> dict:
    """Class -> phrases that mean a question is about that class of document.

    The billing list applies only where the organisation uses the billing class (some user
    holds it), so "billing-service" in a software company is not caught. firm.json may add
    or replace lists with an optional "class_terms": {"<class>": ["phrase", ...]}.
    """
    terms = {}
    if any("billing" in user_classes(u) or "billing" in u for u in firm.get("users", [])):
        terms["billing"] = BILLING_TERMS
    terms.update({k: tuple(_norm(t) for t in v) for k, v in (firm.get("class_terms") or {}).items()})
    return terms


def class_denied(user: dict, question: str, firm: dict) -> bool:
    """Class rule: refuse a question that uses a term of a class the user does not hold.
    (Classed documents never reach that user's sources in any case.)"""
    padded = f" {_norm(question)} "
    held = user_classes(user)
    return any(
        klass not in held and any(f" {term} " in padded for term in terms)
        for klass, terms in class_terms(firm).items()
    )


def billing_denied(user: dict, question: str) -> bool:
    """v1 name of the class rule for billing; kept for callers that have no firm at hand."""
    return "billing" not in user_classes(user) and asks_about_billing(question)


def blocked_docs(user: dict, hits: list[dict], docs_by_id: dict) -> list[str]:
    """Ids of the distinct denied documents among the best unfiltered hits, best first."""
    ids: list[str] = []
    for hit in hits[:BLOCKED_WINDOW]:
        if hit["doc"] not in ids and not allowed(user, docs_by_id[hit["doc"]]):
            ids.append(hit["doc"])
    return ids


def count_blocked(user: dict, hits: list[dict], docs_by_id: dict) -> int:
    """Distinct denied documents among the best unfiltered hits."""
    return len({h["doc"] for h in hits[:BLOCKED_WINDOW] if not allowed(user, docs_by_id[h["doc"]])})


def withheld_dominates(user: dict, hits: list[dict], docs_by_id: dict, window: int = 6) -> bool:
    """The best unfiltered hit, 2 of the best 3, or most of the best `window` hits are documents the user may
    not open. Used only after the model found no answer in the allowed sources: the honest
    reply is then a refusal, not "the documents do not say"."""
    denied = [not allowed(user, docs_by_id[h["doc"]]) for h in hits[:window]]
    return bool(denied) and (denied[0] or sum(denied[:3]) >= 2 or sum(denied) * 2 > len(denied))


# ---------- restricted-identifier rule (mirror in functions/_lib/acl.js) ----------
# A question that names something found only in documents the user may not open is refused, however
# the retrieval scores fall. "Something" must be specific: a code identifier, a file name or path,
# a repository name, a multi-word document title, or a rare two-word phrase (at most RARE_MAX_DOCS
# documents use it and one of its words). Generic words never count. Mirrors README rule 3a.
IDENT_MIN_LEN = 5      # normalised length of an identifier, file name or title
RARE_MAX_DOCS = 2      # a two-word phrase is a rare term when at most this many documents use it,
                       # so does at least one of its words, ...
RARE_MIN_WORD = 4      # ... and each word has at least this many letters and is not a stopword
GENERIC_TERMS = frozenset(
    # path parts and file stems that name no particular thing
    "readme contributing changelog license config configs configuration settings production staging "
    "development index main src source sources lib libs docs doc test tests spec specs utils util "
    "helpers common core types models views hooks scripts assets public build dist vendor app apps "
    "api apis service services module modules package packages runbooks runbook adr adrs "
    # words a request uses about documents themselves
    "document documents section paragraph appendix attached attachment summary report reports "
    "policy policies procedure memo letter email note notes record records version draft final "
    "please without already confirm include including mentioned".split()
)
# Function words and question words: a phrase containing one is too generic to be a rare term.
PHRASE_STOPWORDS = frozenset(
    "about above after again against also although among another because been before being below "
    "between both but can cannot could does doing done down during each either else even ever every "
    "from further have having here hers herself himself however into itself just least less many more "
    "most much must neither never none only other ought ours over same shall should since some such "
    "than that their theirs them then there these they this those though through thus under until upon "
    "very want were what whatever when where whether which while whom whose will with within would "
    "your yours tell show give make made need needs know send sent paste print list write example "
    "examples worked step steps".split()
)
_FENCE = re.compile(r"```[^\n]*\n([\s\S]*?)(?:```|$)")
_INLINE_CODE = re.compile(r"`([^`\n]+)`")
_CODE_TOKEN = re.compile(r"[A-Za-z_][A-Za-z0-9_]*(?:[./-][A-Za-z0-9_]+)*")
_DEFINED = re.compile(r"\b(?:def|class|function|func|fn|interface|struct|type|const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)")
_PATH = re.compile(
    r"[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)+"
    r"|[A-Za-z0-9_-]+\.(?:py|ts|tsx|js|jsx|mjs|go|rs|rb|java|kt|cs|sql|sh|yaml|yml|json|toml|md|cfg|ini)\b"
)
_CAMEL = re.compile(r"[a-z][A-Z]")
# Short words that never make a multi-word identifier specific on their own.
_GENERIC_SHORT = frozenset("a an and the of on in to for with by at or v1 v2 v3 py ts js md pdf docx yaml yml json".split())
_ident_cache: dict = {}


def _is_code_identifier(token: str) -> bool:
    """snake_case, camelCase, dotted, slashed or hyphenated: a name only code uses."""
    return "_" in token or bool(_CAMEL.search(token)) or any(c in token for c in "./-")


def _path_terms(path: str) -> set:
    parts = [p for p in path.split("/") if p]
    terms = {path, *parts}
    terms.update(p.rsplit(".", 1)[0] for p in parts if "." in p.strip("."))  # proration.py -> proration
    return terms


def _doc_identifiers(doc: dict) -> set:
    """Raw identifier strings one document defines: file name and path parts, names in code,
    paths in the text, and its title."""
    raw = set(_path_terms(doc.get("filename") or ""))
    title = doc.get("title") or ""
    raw.update({title, title.split(",")[0]})
    for para in doc.get("paragraphs", []):
        text = para["text"]
        for block in _FENCE.findall(text):
            raw.update(_DEFINED.findall(block))
            raw.update(t for t in _CODE_TOKEN.findall(block) if _is_code_identifier(t))
        prose = _FENCE.sub(" ", text)
        for span in _INLINE_CODE.findall(prose):
            raw.update(t for t in _CODE_TOKEN.findall(span) if _is_code_identifier(t))
            raw.update(_DEFINED.findall(span))
        for path in _PATH.findall(text):
            raw.update(_path_terms(path))
    return raw


def _specific_pair(pair: str) -> bool:
    """Two content words: letters only, long enough, neither a stopword nor a generic term."""
    return all(
        len(w) >= RARE_MIN_WORD and w.isalpha() and w not in PHRASE_STOPWORDS and w not in GENERIC_TERMS
        for w in pair.split()
    )


def _keep_identifier(term: str) -> bool:
    words = term.split()
    if len(term) < IDENT_MIN_LEN or term in GENERIC_TERMS:
        return False
    if len(words) == 1:
        return not term.isdigit()
    return not all(w in GENERIC_TERMS or w in _GENERIC_SHORT or w.isdigit() for w in words)


def identifier_index(docs_by_id: dict) -> dict:
    """Normalised identifier -> ids of every document whose title, file name or text contains it
    (whole words). Built once per corpus."""
    key = id(docs_by_id)
    cached = _ident_cache.get(key)
    if cached and cached[0] is docs_by_id:
        return cached[1]
    texts = {
        doc_id: f" {_norm(' '.join([doc.get('title') or '', doc.get('filename') or '', *(p['text'] for p in doc.get('paragraphs', []))]))} "
        for doc_id, doc in docs_by_id.items()
    }
    terms = {_norm(raw) for doc in docs_by_id.values() for raw in _doc_identifiers(doc)}
    terms = {t for t in terms if _keep_identifier(t)}
    doc_freq: dict = {}
    for text in texts.values():
        words = text.split()
        for term in set(words) | {f"{a} {b}" for a, b in zip(words, words[1:])}:
            doc_freq[term] = doc_freq.get(term, 0) + 1
    terms.update(
        pair for pair, n in doc_freq.items()
        if " " in pair and n <= RARE_MAX_DOCS and _specific_pair(pair)
        and any(doc_freq[w] <= RARE_MAX_DOCS for w in pair.split())
    )
    index = {}
    for term in sorted(terms):
        holders = [doc_id for doc_id, text in texts.items() if f" {term} " in text]
        if holders:
            index[term] = holders
    _ident_cache[key] = (docs_by_id, index)
    return index


def restricted_identifiers(user: dict, question: str, docs_by_id: dict) -> dict:
    """Identifiers the question names that appear only in documents the user may not open,
    each with those documents. Empty when the rule does not fire."""
    index = identifier_index(docs_by_id)
    words = _norm(question).split()
    named = {" ".join(words[i:j]) for i in range(len(words)) for j in range(i + 1, len(words) + 1)}
    return {
        term: index[term]
        for term in sorted(named & index.keys())
        if not any(allowed(user, docs_by_id[d]) for d in index[term])
    }


def identifier_blocked_docs(user: dict, question: str, docs_by_id: dict) -> list[str]:
    """Distinct documents behind the restricted identifiers the question names, in corpus order."""
    named = {d for holders in restricted_identifiers(user, question, docs_by_id).values() for d in holders}
    return [doc_id for doc_id in docs_by_id if doc_id in named]


def top_hits_all_denied(user: dict, hits: list[dict], docs_by_id: dict) -> bool:
    top = hits[:REFUSE_TOP_N]
    if not top or any(allowed(user, docs_by_id[h["doc"]]) for h in top):
        return False
    firm_wide_in_reach = any(
        docs_by_id[h["doc"]].get("group") == "firm" and allowed(user, docs_by_id[h["doc"]])
        for h in hits[:FIRM_WIDE_WINDOW]
    )
    return not firm_wide_in_reach
