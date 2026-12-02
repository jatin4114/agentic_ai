import json

import pytest
from fastapi.testclient import TestClient

from agentic.server import create_app

from .conftest import FakeLLM


def sse_events(text: str):
    return [json.loads(line[6:]) for line in text.splitlines() if line.startswith("data: ")]


@pytest.fixture
def client_factory(settings):
    def make(llm):
        return TestClient(create_app(settings, llm=llm))
    return make


def test_status_reports_ollama_and_models(client_factory):
    with client_factory(FakeLLM()) as client:
        data = client.get("/api/status").json()
    assert data["ollama"]["ok"] and data["models"][0]["name"] == "phi3:latest"
    assert data["default_model_installed"] is True
    assert data["memory"]["backend"] == "keyword"


def test_status_when_ollama_down(client_factory):
    with client_factory(FakeLLM(fail="Can't reach Ollama")) as client:
        data = client.get("/api/status").json()
    assert data["ollama"]["ok"] is False and "reach" in data["ollama"]["error"]


def test_conversation_flow(client_factory, settings):
    llm = FakeLLM(
        decisions=[{"action": "write_file", "args": {"filename": "report.md", "content": "# Hi"}}, {"action": "respond"}],
        answers=["Saved your report."],
    )
    with client_factory(llm) as client:
        conv = client.post("/api/conversations", json={}).json()
        resp = client.post(f"/api/conversations/{conv['id']}/messages", json={"content": "Save a report please"})
        assert resp.status_code == 200
        events = sse_events(resp.text)
        assert events[0]["type"] == "start" and events[0]["title"] == "Save a report please"
        assert events[-1]["type"] == "done" and events[-1]["message_id"]

        full = client.get(f"/api/conversations/{conv['id']}").json()
        assert [m["role"] for m in full["messages"]] == ["user", "assistant"]
        assistant = full["messages"][1]
        assert assistant["content"] == "Saved your report." and assistant["status"] == "complete"
        assert any(t["type"] == "tool_result" for t in assistant["trace"])

        files = client.get("/api/files").json()
        assert files[0]["name"] == "report.md"
        assert client.get("/api/files/report.md").text == "# Hi"
        assert client.get("/api/files/..%2F..%2Fetc%2Fpasswd").status_code in {400, 404}

        assert client.patch(f"/api/conversations/{conv['id']}", json={"title": "Renamed"}).json()["title"] == "Renamed"
        assert client.delete(f"/api/conversations/{conv['id']}").status_code == 204
        assert client.get(f"/api/conversations/{conv['id']}").status_code == 404


def test_error_is_saved_on_message(client_factory):
    with client_factory(FakeLLM(fail="Model 'x' isn't installed.")) as client:
        conv = client.post("/api/conversations", json={}).json()
        events = sse_events(client.post(f"/api/conversations/{conv['id']}/messages", json={"content": "hi"}).text)
        assert events[-1]["type"] == "error"
        msg = client.get(f"/api/conversations/{conv['id']}").json()["messages"][-1]
        assert msg["status"] == "error"


def test_validation(client_factory):
    with client_factory(FakeLLM()) as client:
        conv = client.post("/api/conversations", json={}).json()
        assert client.post(f"/api/conversations/{conv['id']}/messages", json={"content": ""}).status_code == 422
        assert client.post("/api/conversations/nope/messages", json={"content": "x"}).status_code == 404


def test_memory_endpoints(client_factory):
    with client_factory(FakeLLM(answers=["Noted."])) as client:
        conv = client.post("/api/conversations", json={}).json()
        client.post(f"/api/conversations/{conv['id']}/messages", json={"content": "remember my cat is Miso"})
        items = client.get("/api/memory").json()["items"]
        assert len(items) == 1 and "Miso" in items[0]["text"]
        assert client.delete("/api/memory").status_code == 204
        assert client.get("/api/memory").json()["items"] == []


def test_index_served(client_factory):
    with client_factory(FakeLLM()) as client:
        assert "Agentic" in client.get("/").text
        assert client.get("/static/app.js").status_code == 200
