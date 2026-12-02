"""Breaks a request into steps. The plan guides the single agent loop."""

from __future__ import annotations

from typing import Any

from .jsonutil import extract_json
from .llm import LLM
from .prompts import PLANNER_PROMPT

MAX_STEPS = 6


def _step_text(step: Any) -> str:
    if isinstance(step, str):
        return step.strip()
    if isinstance(step, dict):  # models sometimes return {"step": 1, "description": "..."}
        for key in ("description", "step", "task", "action", "text", "title"):
            value = step.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
        strings = [v for v in step.values() if isinstance(v, str) and v.strip()]
        return strings[0].strip() if strings else ""
    return str(step).strip() if step is not None else ""


def normalize_steps(data: dict[str, Any] | None) -> list[str]:
    if not data:
        return []
    raw = data.get("steps") or data.get("plan") or []
    if not isinstance(raw, list):
        return []
    steps = [_step_text(s) for s in raw]
    return [s for s in steps if s][:MAX_STEPS]


async def create_plan(llm: LLM, model: str, request: str) -> list[str]:
    raw = await llm.chat(
        model,
        [{"role": "system", "content": PLANNER_PROMPT}, {"role": "user", "content": request}],
        json_mode=True,
        options={"temperature": 0.2},
    )
    steps = normalize_steps(extract_json(raw))
    return steps if len(steps) > 1 else []
