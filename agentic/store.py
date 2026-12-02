"""SQLite storage for conversations and messages."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from pathlib import Path
from typing import Any

_SCHEMA = """
CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    model TEXT,
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    trace TEXT,
    status TEXT NOT NULL DEFAULT 'complete',
    created_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, id);
"""


class Store:
    def __init__(self, db_path: Path):
        db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._db = sqlite3.connect(str(db_path), check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.execute("PRAGMA foreign_keys = ON")
        self._db.execute("PRAGMA journal_mode = WAL")
        self._db.executescript(_SCHEMA)
        self._db.commit()

    def close(self) -> None:
        self._db.close()

    # -- conversations -------------------------------------------------------

    def create_conversation(self, title: str = "New conversation", model: str | None = None) -> dict[str, Any]:
        now = time.time()
        conv = {"id": uuid.uuid4().hex[:12], "title": title, "model": model, "created_at": now, "updated_at": now}
        with self._lock:
            self._db.execute(
                "INSERT INTO conversations (id, title, model, created_at, updated_at) VALUES (:id, :title, :model, :created_at, :updated_at)",
                conv,
            )
            self._db.commit()
        return conv

    def list_conversations(self, limit: int = 200) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._db.execute(
                "SELECT c.*, (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count "
                "FROM conversations c ORDER BY updated_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [dict(r) for r in rows]

    def get_conversation(self, conv_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._db.execute("SELECT * FROM conversations WHERE id = ?", (conv_id,)).fetchone()
            if not row:
                return None
            msgs = self._db.execute(
                "SELECT id, role, content, trace, status, created_at FROM messages WHERE conversation_id = ? ORDER BY id",
                (conv_id,),
            ).fetchall()
        conv = dict(row)
        conv["messages"] = [
            {**dict(m), "trace": json.loads(m["trace"]) if m["trace"] else []} for m in msgs
        ]
        return conv

    def update_conversation(self, conv_id: str, *, title: str | None = None, model: str | None = None) -> bool:
        fields, values = [], []
        if title is not None:
            fields.append("title = ?")
            values.append(title)
        if model is not None:
            fields.append("model = ?")
            values.append(model)
        fields.append("updated_at = ?")
        values.append(time.time())
        with self._lock:
            cur = self._db.execute(f"UPDATE conversations SET {', '.join(fields)} WHERE id = ?", (*values, conv_id))
            self._db.commit()
        return cur.rowcount > 0

    def delete_conversation(self, conv_id: str) -> bool:
        with self._lock:
            cur = self._db.execute("DELETE FROM conversations WHERE id = ?", (conv_id,))
            self._db.commit()
        return cur.rowcount > 0

    # -- messages ------------------------------------------------------------

    def add_message(
        self, conv_id: str, role: str, content: str, trace: list[dict[str, Any]] | None = None,
        status: str = "complete",
    ) -> int:
        now = time.time()
        with self._lock:
            cur = self._db.execute(
                "INSERT INTO messages (conversation_id, role, content, trace, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (conv_id, role, content, json.dumps(trace) if trace else None, status, now),
            )
            self._db.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (now, conv_id))
            self._db.commit()
        return int(cur.lastrowid)

    def history(self, conv_id: str, limit: int) -> list[dict[str, str]]:
        """Most recent completed turns, oldest first, in chat-message shape."""
        if limit <= 0:
            return []
        with self._lock:
            rows = self._db.execute(
                "SELECT role, content FROM messages WHERE conversation_id = ? AND content != '' "
                "ORDER BY id DESC LIMIT ?",
                (conv_id, limit),
            ).fetchall()
        return [{"role": r["role"], "content": r["content"]} for r in reversed(rows)]
