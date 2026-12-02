"""FastAPI app: JSON API + server-sent-event streaming + the web console."""

from __future__ import annotations

import asyncio
import json
import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import __version__
from .agent import Agent, RunOptions
from .config import Settings
from .llm import LLM, LLMError, OllamaClient
from .memory import Memory, create_memory
from .store import Store
from .tools import ToolError, build_default_tools, resolve_in_workspace

WEB_DIR = Path(__file__).parent / "web"
MAX_MESSAGE_CHARS = 16_000


class NewConversation(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    model: str | None = Field(default=None, max_length=200)


class UpdateConversation(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    model: str | None = Field(default=None, max_length=200)


class SendMessage(BaseModel):
    content: str = Field(min_length=1, max_length=MAX_MESSAGE_CHARS)
    model: str | None = Field(default=None, max_length=200)
    plan: bool = False
    review: bool = False
    memory: bool = True


def _title_from(text: str) -> str:
    line = " ".join(text.strip().split())
    return (line[:57] + "…") if len(line) > 60 else line or "New conversation"


def _sse(event: dict[str, Any]) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False, default=str)}\n\n"


def create_app(
    settings: Settings | None = None, *, llm: LLM | None = None, memory: Memory | None = None,
) -> FastAPI:
    settings = settings or Settings.from_env()
    settings.ensure_dirs()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        yield
        await app.state.llm.aclose()
        app.state.store.close()

    app = FastAPI(title="Agentic Console", version=__version__, lifespan=lifespan)
    app.state.settings = settings
    app.state.llm = llm or OllamaClient(settings.ollama_host, settings.request_timeout)
    app.state.store = Store(settings.db_path)
    app.state.memory = memory or create_memory(settings.memory_enabled, settings.memory_backend, settings.data_dir)
    app.state.tools = build_default_tools(settings.workspace_dir, settings.web_search_enabled)
    app.state.agent = Agent(app.state.llm, app.state.tools, app.state.memory, settings.tool_timeout)

    def store() -> Store:
        return app.state.store

    def conversation_or_404(conv_id: str) -> dict[str, Any]:
        conv = store().get_conversation(conv_id)
        if conv is None:
            raise HTTPException(404, "Conversation not found")
        return conv

    # -- status ----------------------------------------------------------------

    @app.get("/api/status")
    async def status() -> dict[str, Any]:
        llm_: LLM = app.state.llm
        ollama: dict[str, Any] = {"host": settings.ollama_host, "ok": False, "version": None, "error": None}
        models: list[dict[str, Any]] = []
        try:
            ollama["version"] = await llm_.version()
            models = await llm_.list_models()
            ollama["ok"] = True
        except LLMError as exc:
            ollama["error"] = str(exc)
        mem: Memory = app.state.memory
        try:
            mem_count = await asyncio.to_thread(mem.count)
        except Exception:
            mem_count = 0
        names = {m["name"] for m in models}
        default_model = settings.model
        return {
            "version": __version__,
            "ollama": ollama,
            "models": models,
            "default_model": default_model,
            "default_model_installed": (default_model in names or f"{default_model}:latest" in names) if models else None,
            "memory": {"enabled": mem.enabled, "backend": mem.backend, "note": mem.note, "count": mem_count},
            "tools": app.state.tools.specs(),
            "workspace": str(settings.workspace_dir),
            "max_steps": settings.max_steps,
        }

    # -- conversations -----------------------------------------------------------

    @app.get("/api/conversations")
    async def list_conversations() -> list[dict[str, Any]]:
        return store().list_conversations()

    @app.post("/api/conversations", status_code=201)
    async def create_conversation(body: NewConversation) -> dict[str, Any]:
        return store().create_conversation(body.title or "New conversation", body.model)

    @app.get("/api/conversations/{conv_id}")
    async def get_conversation(conv_id: str) -> dict[str, Any]:
        return conversation_or_404(conv_id)

    @app.patch("/api/conversations/{conv_id}")
    async def update_conversation(conv_id: str, body: UpdateConversation) -> dict[str, Any]:
        title = body.title.strip() if body.title else None
        if not store().update_conversation(conv_id, title=title, model=body.model):
            raise HTTPException(404, "Conversation not found")
        return conversation_or_404(conv_id)

    @app.delete("/api/conversations/{conv_id}", status_code=204)
    async def delete_conversation(conv_id: str) -> None:
        if not store().delete_conversation(conv_id):
            raise HTTPException(404, "Conversation not found")

    @app.post("/api/conversations/{conv_id}/messages")
    async def send_message(conv_id: str, body: SendMessage, request: Request) -> StreamingResponse:
        conv = conversation_or_404(conv_id)
        content = body.content.strip()
        if not content:
            raise HTTPException(422, "Message is empty")
        model = body.model or conv.get("model") or settings.model
        history = store().history(conv_id, settings.history_messages)
        store().add_message(conv_id, "user", content)
        updates: dict[str, Any] = {"model": model}
        if not conv["messages"] and conv["title"] == "New conversation":
            updates["title"] = _title_from(content)
        store().update_conversation(conv_id, **updates)

        opts = RunOptions(model=model, plan=body.plan, review=body.review,
                          memory=body.memory, max_steps=settings.max_steps)

        async def stream() -> AsyncIterator[str]:
            trace: list[dict[str, Any]] = []
            answer = ""
            final_status = "stopped"
            yield _sse({"type": "start", "conversation_id": conv_id, "model": model, "title": updates.get("title", conv["title"])})
            try:
                async for event in app.state.agent.run(content, opts, history):
                    etype = event["type"]
                    if etype == "token":
                        answer += event["text"]
                    elif etype == "answer_reset":
                        answer = ""
                    elif etype == "done":
                        answer = event["content"]
                        final_status = "complete"
                        trace.append({"type": "done", "duration_ms": event.get("duration_ms")})
                    elif etype == "error":
                        final_status = "error"
                        trace.append(event)
                    elif etype != "status":
                        trace.append(event)
                    if etype == "done":
                        continue  # sent after the message is saved, with its id
                    yield _sse(event)
            finally:
                # Runs on success, error and client disconnect (Stop button), so partial answers are kept.
                msg_id = store().add_message(conv_id, "assistant", answer.strip(), trace, status=final_status)
            if final_status == "complete":
                yield _sse({"type": "done", "content": answer, "message_id": msg_id,
                            "duration_ms": trace[-1].get("duration_ms") if trace else None})

        return StreamingResponse(
            stream(), media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    # -- workspace files -----------------------------------------------------------

    @app.get("/api/files")
    async def list_files() -> list[dict[str, Any]]:
        root = settings.workspace_dir.resolve()
        files = []
        for p in sorted(root.rglob("*")):
            if p.is_file():
                st = p.stat()
                files.append({"name": p.relative_to(root).as_posix(), "size": st.st_size, "modified": st.st_mtime})
        return files

    def _workspace_path(name: str) -> Path:
        try:
            path = resolve_in_workspace(settings.workspace_dir, name)
        except ToolError as exc:
            raise HTTPException(400, str(exc)) from exc
        if not path.is_file():
            raise HTTPException(404, "File not found")
        return path

    @app.get("/api/files/{name:path}")
    async def get_file(name: str, download: bool = False) -> FileResponse:
        path = _workspace_path(name)
        media = mimetypes.guess_type(path.name)[0] or "text/plain"
        if media.startswith("text/html") or media == "image/svg+xml":
            media = "text/plain"  # never render workspace files as active content
        return FileResponse(
            path, media_type=media, filename=path.name if download else None,
            headers={"X-Content-Type-Options": "nosniff"},
        )

    @app.delete("/api/files/{name:path}", status_code=204)
    async def delete_file(name: str) -> None:
        _workspace_path(name).unlink()

    # -- memory --------------------------------------------------------------------

    @app.get("/api/memory")
    async def list_memory(limit: int = 100) -> dict[str, Any]:
        mem: Memory = app.state.memory
        items = await asyncio.to_thread(mem.recent, max(1, min(limit, 500)))
        return {"enabled": mem.enabled, "backend": mem.backend, "items": [i.to_dict() for i in items]}

    @app.delete("/api/memory/{item_id}", status_code=204)
    async def delete_memory_item(item_id: str) -> None:
        await asyncio.to_thread(app.state.memory.delete, item_id)

    @app.delete("/api/memory", status_code=204)
    async def clear_memory() -> None:
        await asyncio.to_thread(app.state.memory.clear)

    @app.exception_handler(LLMError)
    async def llm_error_handler(_: Request, exc: LLMError) -> JSONResponse:
        return JSONResponse({"detail": str(exc)}, status_code=502)

    # -- web console ---------------------------------------------------------------

    @app.get("/", include_in_schema=False)
    async def index() -> FileResponse:
        return FileResponse(WEB_DIR / "index.html", headers={"Cache-Control": "no-cache"})

    app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")
    return app
