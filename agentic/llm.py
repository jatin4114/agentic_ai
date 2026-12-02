"""Async client for the Ollama REST API.

Talks to Ollama over HTTP directly (no `ollama` package needed), so errors can be
turned into messages a person can act on.
"""

from __future__ import annotations

import json
from typing import Any, AsyncIterator, Protocol

import httpx


class LLMError(RuntimeError):
    """A model call failed in a way the user should see."""


class LLM(Protocol):
    async def chat(
        self, model: str, messages: list[dict[str, str]], *, json_mode: bool = False,
        options: dict[str, Any] | None = None,
    ) -> str: ...

    def stream_chat(
        self, model: str, messages: list[dict[str, str]], *, options: dict[str, Any] | None = None,
    ) -> AsyncIterator[str]: ...

    async def list_models(self) -> list[dict[str, Any]]: ...

    async def version(self) -> str: ...

    async def aclose(self) -> None: ...


class OllamaClient:
    def __init__(self, host: str = "http://localhost:11434", timeout: float = 180.0):
        self.host = host.rstrip("/")
        self._client = httpx.AsyncClient(
            base_url=self.host,
            timeout=httpx.Timeout(timeout, connect=5.0),
        )

    async def aclose(self) -> None:
        await self._client.aclose()

    # -- helpers -----------------------------------------------------------------

    def _connect_error(self) -> LLMError:
        return LLMError(
            f"Can't reach Ollama at {self.host}. Start it with `ollama serve`, "
            "or set OLLAMA_HOST to the right address."
        )

    @staticmethod
    def _http_error(model: str | None, status: int, body: str) -> LLMError:
        try:
            detail = json.loads(body).get("error", body)
        except (ValueError, AttributeError):
            detail = body
        if status == 404 and model:
            return LLMError(f"Model '{model}' isn't installed. Run `ollama pull {model}` and try again.")
        return LLMError(f"Ollama returned HTTP {status}: {str(detail)[:300]}")

    # -- API ---------------------------------------------------------------------

    async def chat(self, model, messages, *, json_mode=False, options=None) -> str:
        payload: dict[str, Any] = {"model": model, "messages": messages, "stream": False}
        if json_mode:
            payload["format"] = "json"
        if options:
            payload["options"] = options
        try:
            resp = await self._client.post("/api/chat", json=payload)
        except httpx.ConnectError as exc:
            raise self._connect_error() from exc
        except httpx.TimeoutException as exc:
            raise LLMError(f"Model '{model}' timed out. Try a smaller model or raise AGENTIC_REQUEST_TIMEOUT.") from exc
        if resp.status_code != 200:
            raise self._http_error(model, resp.status_code, resp.text)
        return resp.json().get("message", {}).get("content", "")

    async def stream_chat(self, model, messages, *, options=None) -> AsyncIterator[str]:
        payload: dict[str, Any] = {"model": model, "messages": messages, "stream": True}
        if options:
            payload["options"] = options
        try:
            async with self._client.stream("POST", "/api/chat", json=payload) as resp:
                if resp.status_code != 200:
                    body = (await resp.aread()).decode("utf-8", "replace")
                    raise self._http_error(model, resp.status_code, body)
                async for line in resp.aiter_lines():
                    if not line.strip():
                        continue
                    try:
                        chunk = json.loads(line)
                    except ValueError:
                        continue
                    if chunk.get("error"):
                        raise LLMError(str(chunk["error"]))
                    text = chunk.get("message", {}).get("content", "")
                    if text:
                        yield text
                    if chunk.get("done"):
                        break
        except httpx.ConnectError as exc:
            raise self._connect_error() from exc
        except httpx.TimeoutException as exc:
            raise LLMError(f"Model '{model}' timed out while answering.") from exc

    async def list_models(self) -> list[dict[str, Any]]:
        try:
            resp = await self._client.get("/api/tags", timeout=5.0)
        except httpx.HTTPError as exc:
            raise self._connect_error() from exc
        if resp.status_code != 200:
            raise self._http_error(None, resp.status_code, resp.text)
        models = []
        for m in resp.json().get("models", []):
            details = m.get("details") or {}
            models.append({
                "name": m.get("name") or m.get("model"),
                "size": m.get("size"),
                "family": details.get("family"),
                "parameters": details.get("parameter_size"),
                "quantization": details.get("quantization_level"),
            })
        return sorted(models, key=lambda m: m["name"] or "")

    async def version(self) -> str:
        try:
            resp = await self._client.get("/api/version", timeout=5.0)
            resp.raise_for_status()
        except httpx.HTTPError as exc:
            raise self._connect_error() from exc
        return resp.json().get("version", "unknown")
