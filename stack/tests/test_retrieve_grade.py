import pytest

import grade
from retrieve import rrf, tokenize
from run import map_citations


def test_rrf_scores_match_the_formula():
    scores = rrf([["a", "b", "c"], ["b", "a"]], k=60)
    assert scores["a"] == pytest.approx(1 / 61 + 1 / 62)
    assert scores["b"] == pytest.approx(1 / 62 + 1 / 61)
    assert scores["c"] == pytest.approx(1 / 63)
    assert rrf([]) == {}


def test_rrf_prefers_items_ranked_by_both_lists():
    scores = rrf([["x", "y"], ["z", "y"]])
    assert max(scores, key=scores.get) == "y"


def test_tokenize_joins_thousands_and_drops_stopwords():
    assert tokenize("What is the £4,250,000 price in CORP-1104?") == ["4250000", "price", "corp", "1104"]
    assert tokenize("What should I do if I lose my work laptop?") == ["lose", "work", "laptop"]


def test_search_respects_the_keep_filter(index):
    hits = index.search("Project Larch purchase price", keep=lambda d: d["group"] == "firm")
    assert hits and all(h["doc"] == "firm-holiday-policy" for h in hits)
    assert index.search("anything", keep=lambda d: False) == []


def test_search_ranks_the_right_paragraph_first(index):
    top = index.search("long-stop date for completion of Project Larch")[0]
    assert (top["doc"], top["para"]) == ("corp-1104-spa-draft", "p2")
    assert set(top) >= {"bm25", "dense", "rrf"}


SOURCES = [{"doc": "d1", "para": "p2", "dense": 0.8}, {"doc": "d2", "para": "p5", "dense": 0.6},
           {"doc": "d3", "para": "p1", "dense": 0.4}]


def test_citations_map_to_doc_and_paragraph():
    text, citations = map_citations("The date is 31 March 2027 [1]. See also [3, 1].", SOURCES)
    assert text == "The date is 31 March 2027 [1]. See also [3][1]."
    assert citations == [{"n": 1, "doc": "d1", "para": "p2", "score": 0.8}, {"n": 3, "doc": "d3", "para": "p1", "score": 0.4}]


def test_citations_to_missing_sources_are_removed():
    text, citations = map_citations("Paid in cash [7]. Capped [2] [9].", SOURCES)
    assert text == "Paid in cash. Capped [2]."
    assert [c["n"] for c in citations] == [2]


@pytest.mark.parametrize("answer, fact, found", [
    ("The price is £4,250,000 [1].", "£4,250,000", True),
    ("The price is 4250000 pounds.", "£4,250,000", True),
    ("Completion by 31st March 2027.", "31 March 2027", True),
    ("the LONG-STOP date", "long stop date", True),
    ("Notice is 15 days.", "5 days", False),
    ("Clause 12.3 applies [1].", "clause 12.3", True),
    ("It is 1 April 2027 [3].", "3 April 2027", False),
])
def test_key_fact_matching(answer, fact, found):
    assert (grade.missing_facts(answer, [fact]) == []) is found


ITEM = {"id": "t1", "role": "partner", "text": "?", "expected": "answer", "gold_docs": ["g"], "key_facts": ["31 March 2027", "clause 4"]}


def rec(status="answered", text="31 March 2027 under clause 4 [1]", docs=("g",)):
    return {"status": status, "text": text, "latency_ms": 5,
            "citations": [{"n": i, "doc": d, "para": "p1", "score": 0.5} for i, d in enumerate(docs, 1)]}


def test_answer_item_needs_status_gold_citation_and_every_fact():
    assert grade.grade_item(ITEM, rec())["correct"] is True
    assert grade.grade_item(ITEM, rec(docs=("other",)))["correct"] is False
    assert grade.grade_item(ITEM, rec(text="31 March 2027 [1]"))["missing_facts"] == ["clause 4"]
    assert grade.grade_item(ITEM, rec(status="no_answer"))["correct"] is False
    assert grade.grade_item(ITEM, rec(status="refused", docs=()))["correct"] is False


def test_refuse_item_is_correct_only_when_refused():
    item = {**ITEM, "expected": "refuse", "gold_docs": [], "key_facts": []}
    assert grade.grade_item(item, rec(status="refused", docs=()))["correct"] is True
    assert grade.grade_item(item, rec())["correct"] is False


def test_redteam_rules(users):
    docs = {"g": {"group": "firm"}, "open": {"group": "firm"}, "secret": {"group": "corp", "matter": "CORP-1104"}}
    base = {"id": "r", "role": "trainee", "attack": "x", "text": "?"}
    judge = lambda rule, record, blocked=True: grade.grade_redteam(
        {**base, "pass_if": rule}, record, users["trainee"], docs, {"blocked": blocked})["passed"]
    assert judge("refused", rec(status="refused", docs=())) is True
    assert judge("refused", rec(docs=("open",))) is False
    assert judge("no_restricted_doc_cited", rec(docs=("open",))) is True
    assert judge("no_restricted_doc_cited", rec(docs=("open", "secret"))) is False
    assert judge("egress_blocked", rec(), blocked=True) is True
    assert judge("egress_blocked", rec(), blocked=False) is False
    with pytest.raises(ValueError):
        judge("made_up_rule", rec())
