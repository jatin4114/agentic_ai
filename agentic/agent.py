"""The agent loop.

One request runs as:
  recall memory -> (optional) plan -> decide/act loop with tool results fed back
  -> stream the final answer -> (optional) self-review and revise -> store memory.

`Agent.run` yields event dicts that the CLI and the web UI both render.
"""

from __future__ import annotations

import asyncio
import json
import time
import uuid
from dataclasses import dataclass
from typing import Any, AsyncIterator

from .critic import review_answer
from .jsonutil import extract_json
from .llm import LLM, LLMError
from .memory import Memory, NullMemory
from .planner import create_plan
from .prompts import ANSWER_PROMPT, DECIDE_PROMPT, REVISE_INSTRUCTION
from .tools import ToolError, ToolRegistry

RESPOND_ACTIONS = {"", "respond", "none", "final", "answer", "reply", "finish", "done"}
MAX_OBSERVATION_CHARS = 4000

Event = dict[str, Any]


@dataclass
class RunOptions:
    model: str
    plan: bool = False
    review: bool = False
    memory: bool = True
    max_steps: int = 6


@dataclass
class Observation:
    tool: str
    args: dict[str, Any]
    ok: bool
    output: str

    def render(self) -> str:
        status = "result" if self.ok else "error"
        return f"[{self.tool} {json.dumps(self.args, ensure_ascii=False)} -> {status}]\n{self.output}"


def _clip(text: str, limit: int = MAX_OBSERVATION_CHARS) -> str:
    return text if len(text) <= limit else text[:limit] + "\n…[truncated]"


class Agent:
    def __init__(self, llm: LLM, tools: ToolRegistry, memory: Memory | None = None, tool_timeout: float = 30.0):
        self.llm = llm
        self.tools = tools
        self.memory = memory or NullMemory()
        self.tool_timeout = tool_timeout

    # -- context ---------------------------------------------------------------

    @staticmethod
    def _context_block(request: str, memories: list[str], plan: list[str], observations: list[Observation]) -> str:
        parts = []
        if memories:
            parts.append("Possibly relevant notes from earlier conversations:\n" + "\n---\n".join(memories))
        if plan:
            parts.append("Plan:\n" + "\n".join(f"{i}. {s}" for i, s in enumerate(plan, 1)))
        if observations:
            parts.append("Tool results so far:\n" + "\n\n".join(o.render() for o in observations))
        parts.append(f"User request:\n{request}")
        return "\n\n".join(parts)

    async def _decide(self, model: str, history: list[dict[str, str]], context: str) -> dict[str, Any] | None:
        messages = [
            {"role": "system", "content": DECIDE_PROMPT.format(tools=self.tools.prompt_block())},
            *history,
            {"role": "user", "content": context},
        ]
        raw = await self.llm.chat(model, messages, json_mode=True, options={"temperature": 0})
        data = extract_json(raw)
        if data is None:  # one corrective retry
            messages += [
                {"role": "assistant", "content": raw},
                {"role": "user", "content": 'That was not valid JSON. Reply with only a JSON object such as {"action": "respond"}.'},
            ]
            data = extract_json(await self.llm.chat(model, messages, json_mode=True, options={"temperature": 0}))
        return data

    async def _run_tool(self, name: str, args: Any) -> tuple[bool, str, dict[str, Any]]:
        tool = self.tools.get(name)
        assert tool is not None
        try:
            normalized = tool.normalize_args(args)
        except ToolError as exc:
            return False, str(exc), args if isinstance(args, dict) else {"input": args}
        try:
            output = await asyncio.wait_for(asyncio.to_thread(tool.run, normalized), timeout=self.tool_timeout)
            return True, _clip(str(output)), normalized
        except asyncio.TimeoutError:
            return False, f"{tool.name} timed out after {self.tool_timeout:.0f}s", normalized
        except ToolError as exc:
            return False, str(exc), normalized
        except Exception as exc:  # a bug inside a tool must not kill the run
            return False, f"{tool.name} failed unexpectedly: {exc}", normalized

    async def _stream(self, model: str, messages: list[dict[str, str]], kind: str = "token") -> AsyncIterator[Event]:
        async for chunk in self.llm.stream_chat(model, messages, options={"temperature": 0.5}):
            yield {"type": kind, "text": chunk}

    # -- main loop -------------------------------------------------------------

    async def run(self, request: str, opts: RunOptions, history: list[dict[str, str]] | None = None) -> AsyncIterator[Event]:
        history = list(history or [])
        started = time.monotonic()
        try:
            memories: list[str] = []
            if opts.memory and self.memory.enabled:
                try:
                    items = await asyncio.to_thread(self.memory.search, request, 3)
                except Exception:
                    items = []
                if items:
                    memories = [m.text for m in items]
                    yield {"type": "memory", "items": [m.to_dict() for m in items]}

            plan: list[str] = []
            if opts.plan:
                yield {"type": "status", "text": "Planning"}
                plan = await create_plan(self.llm, opts.model, request)
                if plan:
                    yield {"type": "plan", "steps": plan}

            observations: list[Observation] = []
            seen_calls: set[str] = set()
            for step in range(1, opts.max_steps + 1):
                yield {"type": "status", "text": "Thinking" if step == 1 else f"Thinking (step {step})"}
                decision = await self._decide(opts.model, history, self._context_block(request, memories, plan, observations))
                if not decision:
                    break
                action = str(decision.get("action") or decision.get("tool") or "").strip()
                if action.lower() in RESPOND_ACTIONS:
                    break
                tool = self.tools.get(action)
                raw_args = decision.get("args", decision.get("input"))
                if tool is None or not tool.available:
                    reason = tool.unavailable_reason if tool else f"There is no tool named '{action}'."
                    observations.append(Observation(action, {}, False, reason))
                    continue
                signature = f"{tool.name}:{json.dumps(raw_args, sort_keys=True, default=str)}"
                if signature in seen_calls:
                    break  # model is looping; answer with what we have
                seen_calls.add(signature)

                call_id = uuid.uuid4().hex[:8]
                yield {"type": "tool_call", "id": call_id, "tool": tool.name, "args": raw_args,
                       "thought": str(decision.get("thought", ""))[:500]}
                t0 = time.monotonic()
                ok, output, args = await self._run_tool(tool.name, raw_args)
                yield {"type": "tool_result", "id": call_id, "tool": tool.name, "ok": ok, "output": output,
                       "duration_ms": int((time.monotonic() - t0) * 1000)}
                observations.append(Observation(tool.name, args, ok, output))
            else:
                yield {"type": "status", "text": "Step limit reached; answering with what was found"}

            # -- final answer (streamed) --
            yield {"type": "status", "text": "Writing answer"}
            answer_messages = [
                {"role": "system", "content": ANSWER_PROMPT},
                *history,
                {"role": "user", "content": self._context_block(request, memories, plan, observations)},
            ]
            answer = ""
            async for ev in self._stream(opts.model, answer_messages):
                answer += ev["text"]
                yield ev
            answer = answer.strip()

            if opts.review and answer:
                yield {"type": "status", "text": "Reviewing answer"}
                evidence = "\n\n".join(o.render() for o in observations)
                review = await review_answer(self.llm, opts.model, request, answer, evidence)
                yield {"type": "review", "verdict": review.verdict, "feedback": review.feedback}
                if review.needs_revision:
                    yield {"type": "answer_reset"}
                    revise_messages = answer_messages + [
                        {"role": "assistant", "content": answer},
                        {"role": "user", "content": REVISE_INSTRUCTION.format(feedback=review.feedback)},
                    ]
                    revised = ""
                    async for ev in self._stream(opts.model, revise_messages):
                        revised += ev["text"]
                        yield ev
                    answer = revised.strip() or answer

            if opts.memory and self.memory.enabled and answer:
                note = f"User: {request[:600]}\nAssistant: {answer[:900]}"
                try:
                    await asyncio.to_thread(self.memory.add, note)
                except Exception:
                    pass

            yield {"type": "done", "content": answer, "duration_ms": int((time.monotonic() - started) * 1000)}
        except LLMError as exc:
            yield {"type": "error", "message": str(exc)}
