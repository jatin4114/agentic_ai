"""Command line entry point: `agentic serve | chat | doctor`."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import webbrowser

from . import __version__
from .agent import Agent, RunOptions
from .config import Settings
from .llm import LLMError, OllamaClient
from .memory import create_memory
from .tools import build_default_tools

DIM, BOLD, RED, GREEN, CYAN, RESET = "\033[2m", "\033[1m", "\033[31m", "\033[32m", "\033[36m", "\033[0m"


def _c(code: str, text: str) -> str:
    return f"{code}{text}{RESET}" if sys.stdout.isatty() else text


# -- serve -----------------------------------------------------------------------

def cmd_serve(args: argparse.Namespace, settings: Settings) -> int:
    import uvicorn

    from .server import create_app

    host, port = args.host or settings.host, args.port or settings.port
    if host not in {"127.0.0.1", "localhost", "::1"}:
        print(_c(RED, f"Warning: listening on {host}. The API has no authentication and can write files "
                      "in the workspace. Only do this on a trusted network."))
    url = f"http://{'localhost' if host in {'0.0.0.0', '127.0.0.1'} else host}:{port}"
    print(f"{_c(BOLD, 'Agentic Console')} {__version__} → {_c(CYAN, url)}")
    if args.open:
        webbrowser.open(url)
    uvicorn.run(create_app(settings), host=host, port=port, log_level="warning")
    return 0


# -- chat ------------------------------------------------------------------------

async def _chat(args: argparse.Namespace, settings: Settings) -> int:
    llm = OllamaClient(settings.ollama_host, settings.request_timeout)
    try:
        try:
            await llm.version()
        except LLMError as exc:
            print(_c(RED, str(exc)))
            return 1
        memory = create_memory(settings.memory_enabled and not args.no_memory, settings.memory_backend, settings.data_dir)
        agent = Agent(llm, build_default_tools(settings.workspace_dir, settings.web_search_enabled), memory,
                      settings.tool_timeout)
        opts = RunOptions(model=args.model or settings.model, plan=args.plan, review=args.review,
                          memory=memory.enabled, max_steps=settings.max_steps)
        history: list[dict[str, str]] = []
        print(f"{_c(BOLD, 'Agentic')} · model {_c(CYAN, opts.model)} · memory {memory.backend}"
              f"{' · plan' if opts.plan else ''}{' · review' if opts.review else ''}")
        print(_c(DIM, "Type a message. /exit to quit, /clear to reset the conversation.\n"))
        while True:
            try:
                user = input(_c(BOLD, "You › ")).strip()
            except (EOFError, KeyboardInterrupt):
                print()
                return 0
            if not user:
                continue
            if user.lower() in {"/exit", "/quit", "exit", "quit"}:
                return 0
            if user.lower() == "/clear":
                history.clear()
                print(_c(DIM, "Conversation cleared."))
                continue

            answer = ""
            started_answer = False
            try:
                async for ev in agent.run(user, opts, history[-settings.history_messages:]):
                    t = ev["type"]
                    if t == "plan":
                        print(_c(DIM, "Plan:"))
                        for i, s in enumerate(ev["steps"], 1):
                            print(_c(DIM, f"  {i}. {s}"))
                    elif t == "memory":
                        print(_c(DIM, f"Recalled {len(ev['items'])} memory item(s)"))
                    elif t == "tool_call":
                        print(_c(CYAN, f"→ {ev['tool']}") + _c(DIM, f" {json.dumps(ev['args'], ensure_ascii=False)}"))
                    elif t == "tool_result":
                        mark = _c(GREEN, "✓") if ev["ok"] else _c(RED, "✗")
                        first = ev["output"].strip().splitlines()[0] if ev["output"].strip() else ""
                        took = f"({ev['duration_ms']} ms)"
                        print(f"  {mark} {_c(DIM, first[:160])} {_c(DIM, took)}")
                    elif t == "token":
                        if not started_answer:
                            print(_c(BOLD, "\nAgent › "), end="")
                            started_answer = True
                        print(ev["text"], end="", flush=True)
                        answer += ev["text"]
                    elif t == "review":
                        print(_c(DIM, f"\n[review: {ev['verdict']}] {ev['feedback']}"))
                    elif t == "answer_reset":
                        answer = ""
                        print(_c(BOLD, "\nRevised › "), end="")
                    elif t == "done":
                        answer = ev["content"]
                        print(_c(DIM, f"\n({ev['duration_ms'] / 1000:.1f}s)\n"))
                    elif t == "error":
                        print(_c(RED, f"\n{ev['message']}\n"))
            except KeyboardInterrupt:
                print(_c(DIM, "\n[stopped]\n"))
            if answer:
                history += [{"role": "user", "content": user}, {"role": "assistant", "content": answer}]
    finally:
        await llm.aclose()


def cmd_chat(args: argparse.Namespace, settings: Settings) -> int:
    try:
        return asyncio.run(_chat(args, settings))
    except KeyboardInterrupt:
        return 0


# -- doctor ----------------------------------------------------------------------

async def _doctor(settings: Settings) -> int:
    ok = True
    llm = OllamaClient(settings.ollama_host, 10)
    print(f"Agentic {__version__}")
    print(f"  data dir   {settings.data_dir}")
    try:
        version = await llm.version()
        models = [m["name"] for m in await llm.list_models()]
        print(f"  {_c(GREEN, '✓')} Ollama {version} at {settings.ollama_host}")
        wanted = settings.model
        if wanted in models or f"{wanted}:latest" in models:
            print(f"  {_c(GREEN, '✓')} model {wanted} installed")
        else:
            ok = False
            print(f"  {_c(RED, '✗')} model {wanted} not installed: run `ollama pull {wanted}`"
                  f" (installed: {', '.join(models) or 'none'})")
    except LLMError as exc:
        ok = False
        print(f"  {_c(RED, '✗')} {exc}")
    finally:
        await llm.aclose()
    mem = create_memory(settings.memory_enabled, settings.memory_backend, settings.data_dir)
    print(f"  {_c(GREEN, '✓') if mem.enabled else '-'} memory: {mem.backend} — {mem.note}")
    for tool in build_default_tools(settings.workspace_dir, settings.web_search_enabled).tools.values():
        mark = _c(GREEN, "✓") if tool.available else "-"
        print(f"  {mark} tool {tool.name}{'' if tool.available else ' — ' + tool.unavailable_reason}")
    return 0 if ok else 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="agentic", description="Local tool-using AI agent for Ollama.")
    parser.add_argument("--version", action="version", version=f"agentic {__version__}")
    sub = parser.add_subparsers(dest="command")

    p_serve = sub.add_parser("serve", help="run the web console (default)")
    p_serve.add_argument("--host", help="bind address (default 127.0.0.1)")
    p_serve.add_argument("--port", type=int, help="port (default 8000)")
    p_serve.add_argument("--open", action="store_true", help="open the console in a browser")

    p_chat = sub.add_parser("chat", help="chat in the terminal")
    p_chat.add_argument("--model", help="Ollama model name")
    p_chat.add_argument("--plan", action="store_true", help="plan multi-step requests first")
    p_chat.add_argument("--review", action="store_true", help="self-review answers before finishing")
    p_chat.add_argument("--no-memory", action="store_true", help="don't recall or store long-term memory")

    sub.add_parser("doctor", help="check Ollama, models and optional features")

    args = parser.parse_args(argv)
    settings = Settings.from_env()
    settings.ensure_dirs()
    if args.command == "chat":
        return cmd_chat(args, settings)
    if args.command == "doctor":
        return asyncio.run(_doctor(settings))
    if args.command is None:
        args = parser.parse_args(["serve", *(argv or [])])
    return cmd_serve(args, settings)


if __name__ == "__main__":
    raise SystemExit(main())
