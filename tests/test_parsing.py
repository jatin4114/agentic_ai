from agentic.critic import parse_review
from agentic.jsonutil import extract_json
from agentic.planner import normalize_steps


def test_extract_nested_json_with_chatter():
    text = 'Sure! Here you go:\n{"action": "write_file", "args": {"filename": "a.md", "content": "x"}} hope that helps'
    assert extract_json(text) == {"action": "write_file", "args": {"filename": "a.md", "content": "x"}}


def test_extract_fenced_json():
    assert extract_json('```json\n{"steps": ["a", "b"]}\n```') == {"steps": ["a", "b"]}


def test_extract_invalid_returns_none():
    assert extract_json("no json here {oops") is None
    assert extract_json("") is None


def test_plan_steps_normalized_from_dicts():
    data = {"steps": [{"step": 1, "description": "Find data"}, "Summarize", {"x": 2}, ""]}
    assert normalize_steps(data) == ["Find data", "Summarize"]
    assert normalize_steps({"steps": "not a list"}) == []
    assert normalize_steps(None) == []


def test_review_parsing_defaults_to_good():
    assert parse_review('{"verdict": "IMPROVE", "feedback": "Missed part 2"}').needs_revision
    assert not parse_review("GOOD").needs_revision
    assert not parse_review('{"verdict": "improve", "feedback": ""}').needs_revision
