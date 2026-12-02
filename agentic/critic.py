"""Self-review of final answers (never of raw tool output)."""

from __future__ import annotations

from dataclasses import dataclass

from .jsonutil import extract_json
from .llm import LLM
from .prompts import CRITIC_PROMPT


@dataclass
class Review:
    verdict: str  # "good" | "improve"
    feedback: str

    @property
    def needs_revision(self) -> bool:
        return self.verdict == "improve" and bool(self.feedback)


def parse_review(raw: str) -> Review:
    data = extract_json(raw) or {}
    verdict = str(data.get("verdict", "")).strip().lower()
    feedback = str(data.get("feedback", "")).strip()
    if verdict not in {"good", "improve"}:
        # Unparseable review: keep the original answer rather than risk degrading it.
        return Review("good", "")
    return Review(verdict, feedback)


async def review_answer(llm: LLM, model: str, request: str, answer: str, evidence: str = "") -> Review:
    content = f"Request:\n{request}\n\nAnswer:\n{answer}"
    if evidence:
        content += f"\n\nTool results the answer should rely on:\n{evidence}"
    raw = await llm.chat(
        model,
        [{"role": "system", "content": CRITIC_PROMPT}, {"role": "user", "content": content}],
        json_mode=True,
        options={"temperature": 0},
    )
    return parse_review(raw)
