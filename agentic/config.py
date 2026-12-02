"""Runtime configuration, read from environment variables (and an optional .env file)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def _load_dotenv(path: Path = Path(".env")) -> None:
    """Minimal .env loader so we don't need python-dotenv. Existing env vars win."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


def _env_bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, default))
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    ollama_host: str = "http://localhost:11434"
    model: str = "phi3"
    data_dir: Path = field(default_factory=lambda: Path.home() / ".agentic")
    max_steps: int = 6
    request_timeout: float = 180.0
    tool_timeout: float = 30.0
    history_messages: int = 12
    memory_enabled: bool = True
    memory_backend: str = "auto"  # auto | chroma | keyword
    web_search_enabled: bool = True
    host: str = "127.0.0.1"
    port: int = 8000

    @property
    def workspace_dir(self) -> Path:
        return self.data_dir / "workspace"

    @property
    def db_path(self) -> Path:
        return self.data_dir / "agentic.db"

    def ensure_dirs(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.workspace_dir.mkdir(parents=True, exist_ok=True)

    @classmethod
    def from_env(cls) -> "Settings":
        _load_dotenv()
        data_dir = os.getenv("AGENTIC_DATA_DIR")
        return cls(
            ollama_host=os.getenv("OLLAMA_HOST", cls.ollama_host).rstrip("/"),
            model=os.getenv("AGENTIC_MODEL", cls.model),
            data_dir=Path(data_dir).expanduser() if data_dir else Path.home() / ".agentic",
            max_steps=max(1, _env_int("AGENTIC_MAX_STEPS", cls.max_steps)),
            request_timeout=_env_float("AGENTIC_REQUEST_TIMEOUT", cls.request_timeout),
            tool_timeout=_env_float("AGENTIC_TOOL_TIMEOUT", cls.tool_timeout),
            history_messages=max(0, _env_int("AGENTIC_HISTORY_MESSAGES", cls.history_messages)),
            memory_enabled=_env_bool("AGENTIC_MEMORY", cls.memory_enabled),
            memory_backend=os.getenv("AGENTIC_MEMORY_BACKEND", cls.memory_backend).lower(),
            web_search_enabled=_env_bool("AGENTIC_WEB_SEARCH", cls.web_search_enabled),
            host=os.getenv("AGENTIC_HOST", cls.host),
            port=_env_int("AGENTIC_PORT", cls.port),
        )
