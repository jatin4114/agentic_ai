from agentic.agent import Agent, RunOptions
from agentic.memory import KeywordMemory
from agentic.tools import build_default_tools

from .conftest import FakeLLM


async def collect(agent, request, **opts):
    return [ev async for ev in agent.run(request, RunOptions(model="m", **opts))]


def types(events):
    return [e["type"] for e in events if e["type"] not in {"status", "token"}]


async def test_direct_answer_streams(workspace):
    llm = FakeLLM(decisions=[{"action": "respond"}], answers=["Hello there!"])
    events = await collect(Agent(llm, build_default_tools(workspace, False)), "hi")
    assert types(events) == ["done"]
    assert "".join(e["text"] for e in events if e["type"] == "token") == "Hello there!"
    assert events[-1]["content"] == "Hello there!"


async def test_tool_result_is_fed_back_to_answer(workspace):
    llm = FakeLLM(
        decisions=[{"thought": "math", "action": "calculator", "args": {"expression": "17*23"}}, {"action": "respond"}],
        answers=["17 × 23 = 391"],
    )
    events = await collect(Agent(llm, build_default_tools(workspace, False)), "what is 17*23")
    call, result = [e for e in events if e["type"] in {"tool_call", "tool_result"}]
    assert call["tool"] == "calculator" and result["ok"] and result["output"] == "391"
    # The answer prompt must contain the tool observation (the original code never passed it back).
    answer_prompt = [c for c in llm.calls if c["kind"] == "stream"][0]["messages"][-1]["content"]
    assert "391" in answer_prompt


async def test_tool_error_does_not_crash(workspace):
    llm = FakeLLM(decisions=[{"action": "calculator", "args": {"expression": "__import__('os')"}}, {"action": "respond"}])
    events = await collect(Agent(llm, build_default_tools(workspace, False)), "hack")
    result = next(e for e in events if e["type"] == "tool_result")
    assert result["ok"] is False
    assert events[-1]["type"] == "done"


async def test_repeated_call_and_unknown_tool_are_bounded(workspace):
    same = {"action": "calculator", "args": {"expression": "1+1"}}
    llm = FakeLLM(decisions=[{"action": "teleport"}, same, same, same])
    events = await collect(Agent(llm, build_default_tools(workspace, False)), "loop")
    assert sum(e["type"] == "tool_call" for e in events) == 1
    assert events[-1]["type"] == "done"


async def test_step_limit(workspace):
    llm = FakeLLM(decisions=[{"action": "calculator", "args": {"expression": f"{i}+1"}} for i in range(10)])
    events = await collect(Agent(llm, build_default_tools(workspace, False)), "x", max_steps=3)
    assert sum(e["type"] == "tool_call" for e in events) == 3
    assert events[-1]["type"] == "done"


async def test_invalid_json_gets_one_retry(workspace):
    llm = FakeLLM(decisions=["not json", {"action": "current_time"}, {"action": "respond"}])
    events = await collect(Agent(llm, build_default_tools(workspace, False)), "time?")
    assert any(e["type"] == "tool_call" and e["tool"] == "current_time" for e in events)


async def test_plan_and_review_revision(workspace):
    llm = FakeLLM(
        decisions=[
            {"steps": ["Research", "Summarize"]},        # planner
            {"action": "respond"},                       # decide
            {"verdict": "improve", "feedback": "Add the second point."},  # critic
        ],
        answers=["Draft", "Better answer"],
    )
    events = await collect(Agent(llm, build_default_tools(workspace, False)), "do two things", plan=True, review=True)
    assert types(events) == ["plan", "review", "answer_reset", "done"]
    assert events[-1]["content"] == "Better answer"


async def test_llm_error_becomes_event(workspace):
    events = await collect(Agent(FakeLLM(fail="Can't reach Ollama"), build_default_tools(workspace, False)), "hi")
    assert events[-1] == {"type": "error", "message": "Can't reach Ollama"}


async def test_memory_recall_and_store(tmp_path, workspace):
    mem = KeywordMemory(tmp_path / "m.db")
    mem.add("User: my favourite language is Rust\nAssistant: noted")
    llm = FakeLLM(answers=["You like Rust."])
    events = await collect(Agent(llm, build_default_tools(workspace, False), mem), "which language is my favourite?")
    assert events[0]["type"] == "memory"
    assert mem.count() == 2
    events = await collect(Agent(FakeLLM(), build_default_tools(workspace, False), mem), "hi", memory=False)
    assert mem.count() == 2
