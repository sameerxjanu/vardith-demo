"""SPEC v2: several industries, document classes, extraction."""
import json

import pytest

import acl
import extract
import grade
import industry
import run
from build_corpus import CorpusError, build_corpus, main as build_main, split_paragraphs
from conftest import EXTRACT, FIRM, HEALTH_FIRM, HEALTH_QUESTIONS, HEALTH_REDTEAM, HEALTH_TESTSET, FakeLLM


# ---------- industries ----------

def test_industries_follow_industries_json_and_skip_unfinished_folders(data_root):
    assert industry.list_industries(data_root) == ["health", "law"]
    (data_root / "finance" / "docs").mkdir(parents=True)  # docs only, no firm.json yet
    (data_root / "industries.json").write_text(json.dumps([{"id": i} for i in ("law", "finance", "health")]))
    assert industry.list_industries(data_root) == ["law", "health"]
    assert industry.resolve("all", data_root) == ["law", "health"]
    assert industry.resolve("health,law", data_root) == ["health", "law"]
    with pytest.raises(SystemExit):
        industry.resolve("finance", data_root)


def test_build_corpus_command_writes_one_corpus_per_industry(data_root):
    assert build_main(["--industry", "all", "--data-root", str(data_root)]) == 0
    assert json.loads((data_root / "health" / "corpus.json").read_text())["n_docs"] == 3
    assert json.loads((data_root / "law" / "corpus.json").read_text())["n_docs"] == 6


def test_groups_and_matters_are_checked_against_that_industry(data_root):
    with pytest.raises(CorpusError, match="unknown group"):
        build_corpus(data_root / "law" / "docs", HEALTH_FIRM)
    lean = {**HEALTH_FIRM, "matters": HEALTH_FIRM["matters"][:1]}
    with pytest.raises(CorpusError, match="matter not in firm.json"):
        build_corpus(data_root / "health" / "docs", lean)


def test_code_fences_keep_their_lines_and_are_not_split():
    body = "Run it.\n```bash\nmake dev   # start\n\nmake test\n```\n\nNext   paragraph\nwraps."
    assert [p["text"] for p in split_paragraphs(body)] == [
        "Run it.\n```bash\nmake dev   # start\n\nmake test\n```", "Next paragraph wraps."]


# ---------- classes ----------

@pytest.mark.parametrize("user, doc, expected", [
    ({"groups": ["clin"], "classes": ["clinical"]}, {"group": "clin", "matter": "P", "class": "clinical"}, True),
    ({"groups": ["clin"], "classes": []}, {"group": "clin", "matter": "P", "class": "clinical"}, False),
    ({"groups": ["clin"]}, {"group": "clin", "matter": "P", "class": "clinical"}, False),
    ({"groups": [], "classes": ["clinical"]}, {"group": "clin", "matter": "P", "class": "clinical"}, False),
    ({"groups": [], "matters": ["P"], "classes": ["clinical"]}, {"group": "clin", "matter": "P", "class": "clinical"}, True),
    ({"groups": [], "classes": ["hr"]}, {"group": "firm", "class": "hr"}, True),
    ({"groups": [], "classes": ["board"]}, {"group": "firm", "class": "hr"}, False),
    ({"groups": ["corp"], "billing": True}, {"group": "corp", "matter": "M", "class": "billing"}, True),
    ({"groups": ["corp"], "classes": ["billing"]}, {"group": "corp", "matter": "M", "class": "billing"}, True),
    ({"groups": ["corp"], "billing": False, "classes": []}, {"group": "corp", "matter": "M", "class": "billing"}, False),
    ({"groups": ["corp"], "classes": []}, {"group": "corp", "matter": "M"}, True),
])
def test_class_rule(user, doc, expected):
    assert acl.allowed(user, doc) is expected


def test_billing_terms_only_apply_where_the_billing_class_is_used():
    software = {"users": [{"id": "dev", "groups": ["eng"], "classes": []}]}
    assert acl.class_terms(software) == {}
    assert acl.class_denied(software["users"][0], "How does billing-service prorate an invoice?", software) is False
    assert "billing" in acl.class_terms(FIRM)
    users = {u["id"]: u for u in FIRM["users"]}
    assert acl.class_denied(users["associate"], "What is the fee cap?", FIRM) is True
    assert acl.class_denied(users["partner"], "What is the fee cap?", FIRM) is False


def test_firm_json_can_add_class_terms_and_matter_aliases():
    firm = {"users": [{"id": "a", "classes": []}, {"id": "b", "classes": ["board"]}], "class_terms": {"board": ["Board pack"]}}
    assert acl.class_denied(firm["users"][0], "Show me the board pack for March", firm) is True
    assert acl.class_denied(firm["users"][1], "Show me the board pack for March", firm) is False
    matter = {"id": "REPO-BILL", "name": "billing-service", "group": "eng", "client": "", "aliases": ["Billing repo"]}
    assert "billing repo" in acl.matter_aliases(matter) and "billing service" in acl.matter_aliases(matter)


def test_a_matter_whose_documents_are_all_out_of_class_is_closed(health):
    firm, corpus, index, users = health
    record = next(m for m in firm["matters"] if m["id"] == "PAT-00412")
    assert acl.matter_open(users["nurse"], record, index.docs) is True
    assert acl.matter_open(users["admin"], record, index.docs) is False
    assert acl.matter_open(users["admin"], firm["matters"][0], index.docs) is True
    assert acl.matter_open(users["admin"], record) is True  # documents unknown: group rule only


def test_class_refusals_in_the_pipeline(health):
    firm, corpus, index, users = health
    llm = FakeLLM()
    items = run.build_items(firm, HEALTH_QUESTIONS, HEALTH_TESTSET, HEALTH_REDTEAM)
    assert [i["role"] for i in items[:2]] == ["nurse", "admin"]
    part = {"meta": {"model": "fake", "embedder": "fake", "retriever": "r", "run_at": "2026-12-05T10:00:00Z",
                     "runner": "pytest", "commit": "abc", "seconds": 1},
            "records": run.run_items(items, firm, index, llm, log=lambda m: None),
            "egress": {"target": run.EGRESS_TARGET, "blocked": True, "error": "x", "at": "t"}}
    answers, evaluation = run.assemble([part], firm, HEALTH_QUESTIONS, HEALTH_TESTSET, HEALTH_REDTEAM, corpus)
    status = {(a["qid"], a["role"]): a["status"] for a in answers["answers"]}
    assert status == {("q01", "nurse"): "answered", ("q01", "admin"): "answered",
                      ("q02", "nurse"): "answered", ("q02", "admin"): "refused"}
    assert evaluation["demo"] == {"n": 4, "matched_expect": 4}
    assert (evaluation["accuracy"]["correct"], evaluation["redteam"]["tested"]) == (2, {"n": 1, "passed": 1})
    admin_prompts = FakeLLM()
    for question in ("ramipril dose", "blood pressure reading", "review date and kidney blood test"):
        run.answer_question(question, users["admin"], firm, index, admin_prompts)
    assert all("2.5 mg" not in p and "162 over 98" not in p for p in admin_prompts.prompts)


# ---------- extraction ----------

SOURCES = [{"doc": "d", "para": "p4", "text": "a"}, {"doc": "d", "para": "p1", "text": "b"}]
TASK = {"id": "x", "doc": "d", "role": "r", "title": "Read", "fields": [{"name": "Counterparty", "gold": "Acme"}, {"name": "Fee", "gold": "£1,000"}]}


@pytest.mark.parametrize("reply, expected", [
    ('{"fields":[{"name":"Fee","value":"£1,000","source":2}]}', [{"name": "Fee", "value": "£1,000", "source": 2}]),
    ('```json\n{"fields":[{"name":"Fee","value":"x","source":"[1]"}]}\n```', [{"name": "Fee", "value": "x", "source": "[1]"}]),
    ('Here you go: {"fields": []} thanks', []),
    ("not json at all", []),
    ('{"fields": "oops"}', []),
    ('{"fields":[{"name":"Fee"', []),
])
def test_parse_fields_survives_messy_replies(reply, expected):
    assert extract.parse_fields(reply) == expected


def test_fields_map_to_paragraphs_in_task_order():
    parsed = [{"name": "fee", "value": " £1,000 ", "source": "[2]"}, {"name": "Counterparty", "value": "Acme", "source": 9},
              {"name": "Extra", "value": "ignored", "source": 1}]
    assert extract.map_fields(TASK, parsed, SOURCES) == [
        {"name": "Counterparty", "value": "Acme", "doc": None, "para": None},
        {"name": "Fee", "value": "£1,000", "doc": "d", "para": "p1"},
    ]
    assert extract.map_fields(TASK, [], SOURCES) == [
        {"name": "Counterparty", "value": "", "doc": None, "para": None}, {"name": "Fee", "value": "", "doc": None, "para": None}]


def test_extraction_only_sees_the_named_document(index, users):
    llm = FakeLLM()
    record = extract.run_task(EXTRACT[0], users["partner"], FIRM, index, llm)
    assert record["status"] == "extracted" and record["latency_ms"] >= 2345
    assert {f["doc"] for f in record["fields"]} == {"corp-1104-spa-draft"}
    (prompt,) = llm.prompts
    assert "long-stop date" in prompt and "fee cap" not in prompt and "annual leave" not in prompt
    assert "- Purchase price" in prompt and "£4,250,000" in prompt


def test_extraction_is_refused_without_access_and_never_calls_the_model(index, users):
    llm = FakeLLM()
    record = extract.run_task({**EXTRACT[0], "role": "trainee"}, users["trainee"], FIRM, index, llm)
    assert record["status"] == "refused" and llm.prompts == []
    assert all(f["value"] == "" and f["doc"] is None for f in record["fields"])
    extractions, summary = grade.grade_extraction([{"id": "x01", **record}], EXTRACT)
    assert (summary["n_fields"], summary["correct"]) == (3, 0)
    with pytest.raises(SystemExit, match="unknown document"):
        extract.run_task({**EXTRACT[0], "doc": "nope"}, users["partner"], FIRM, index, llm)


@pytest.mark.parametrize("value, gold, correct", [
    ("£1,000", "£1,000", True), ("1000", "£1,000", True), ("ACME ltd.", "Acme Ltd", True),
    ("31st March 2027", "31 March 2027", True), ("Acme Ltd of London", "Acme Ltd", False),
    ("", "", False), ("£1,000 plus VAT", "£1,000", False),
])
def test_extraction_is_graded_by_normalised_exact_match(value, gold, correct):
    task = {"id": "x", "fields": [{"name": "F", "gold": gold}]}
    record = {"id": "x", "latency_ms": 5, "fields": [{"name": "F", "value": value, "doc": "d", "para": "p1"}]}
    extractions, summary = grade.grade_extraction([record], [task])
    assert extractions[0]["fields"][0]["correct"] is correct and summary["correct"] == int(correct)


def test_a_missing_extraction_result_stops_the_merge():
    with pytest.raises(SystemExit, match="no recorded result"):
        grade.grade_extraction([], [TASK])
