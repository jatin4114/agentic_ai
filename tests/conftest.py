from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from agentic.config import Settings
from agentic.llm import LLMError


class FakeLLM:
    """Scripted LLM. `decisions` feed json-mode chat calls, `answers` feed streams."""

    def __init__(self, decisions=None, answers=None, fail: str | None = None):
        self.decisions: list[Any] = list(decisions or [])
        self.answers: list[str] = list(answers or [])
        self.fail = fail
        self.calls: list[dict[str, Any]] = []

    async def chat(self, model, messages, *, json_mode=False, options=None):
        self.calls.append({"kind": "chat", "messages": messages, "json_mode": json_mode})
        if self.fail:
            raise LLMError(self.fail)
        item = self.decisions.pop(0) if self.decisions else {"action": "respond"}
        return item if isinstance(item, str) else json.dumps(item)

    async def stream_chat(self, model, messages, *, options=None):
        self.calls.append({"kind": "stream", "messages": messages})
        if self.fail:
            raise LLMError(self.fail)
        text = self.answers.pop(0) if self.answers else "ok"
        for i in range(0, len(text), 4):
            yield text[i:i + 4]

    async def list_models(self):
        if self.fail:
            raise LLMError(self.fail)
        return [{"name": "phi3:latest", "size": 2_200_000_000, "family": "phi3", "parameters": "3.8B", "quantization": "Q4_0"}]

    async def version(self):
        if self.fail:
            raise LLMError(self.fail)
        return "0.9.0"

    async def aclose(self):
        pass


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(data_dir=tmp_path / "data", memory_backend="keyword", web_search_enabled=False)


@pytest.fixture
def workspace(tmp_path: Path) -> Path:
    ws = tmp_path / "ws"
    ws.mkdir()
    return ws
