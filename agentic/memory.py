"""Long-term memory across conversations.

Two persistent backends:
- `ChromaMemory`: semantic search with ChromaDB (optional extra: `pip install 'agentic-ai[memory]'`).
- `KeywordMemory`: SQLite full-text search; no extra dependencies, used when ChromaDB is missing.
"""

from __future__ import annotations

import re
import sqlite3
import threading
import time
import uuid
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Protocol


@dataclass
class MemoryItem:
    id: str
    text: str
    created_at: float
    score: float | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class Memory(Protocol):
    backend: str
    enabled: bool
    note: str

    def add(self, text: str) -> None: ...
    def search(self, query: str, k: int = 3) -> list[MemoryItem]: ...
    def recent(self, limit: int = 50) -> list[MemoryItem]: ...
    def delete(self, item_id: str) -> None: ...
    def clear(self) -> None: ...
    def count(self) -> int: ...


class NullMemory:
    backend = "off"
    enabled = False

    def __init__(self, note: str = "Memory is turned off."):
        self.note = note

    def add(self, text: str) -> None: ...
    def search(self, query: str, k: int = 3) -> list[MemoryItem]: return []
    def recent(self, limit: int = 50) -> list[MemoryItem]: return []
    def delete(self, item_id: str) -> None: ...
    def clear(self) -> None: ...
    def count(self) -> int: return 0


_STOPWORDS = set(
    "a an the and or but if then of to in on at for with by from is are was were be been am i you "
    "he she it we they me my your our their this that these those what which who whom how why when "
    "where do does did can could should would will shall may might must not no yes please thanks "
    "about as into than so too very just also tell give show make get let".split()
)


class KeywordMemory:
    backend = "keyword"
    enabled = True
    note = "Keyword memory (SQLite). Install the memory extra for semantic recall."

    def __init__(self, db_path: Path):
        db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._db = sqlite3.connect(str(db_path), check_same_thread=False)
        self._db.execute(
            "CREATE VIRTUAL TABLE IF NOT EXISTS memories USING fts5(id UNINDEXED, text, created_at UNINDEXED)"
        )
        self._db.commit()

    def add(self, text: str) -> None:
        if not text.strip():
            return
        with self._lock:
            self._db.execute(
                "INSERT INTO memories (id, text, created_at) VALUES (?, ?, ?)",
                (uuid.uuid4().hex, text, time.time()),
            )
            self._db.commit()

    def search(self, query: str, k: int = 3) -> list[MemoryItem]:
        words = [w for w in re.findall(r"[A-Za-z0-9_]{3,}", query.lower()) if w not in _STOPWORDS]
        if not words:
            return []
        match = " OR ".join(f'"{w}"' for w in dict.fromkeys(words))
        with self._lock:
            rows = self._db.execute(
                "SELECT id, text, created_at, bm25(memories) AS rank FROM memories "
                "WHERE memories MATCH ? ORDER BY rank LIMIT ?",
                (match, k),
            ).fetchall()
        return [MemoryItem(r[0], r[1], float(r[2]), score=round(-float(r[3]), 3)) for r in rows]

    def recent(self, limit: int = 50) -> list[MemoryItem]:
        with self._lock:
            rows = self._db.execute(
                "SELECT id, text, created_at FROM memories ORDER BY CAST(created_at AS REAL) DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [MemoryItem(r[0], r[1], float(r[2])) for r in rows]

    def delete(self, item_id: str) -> None:
        with self._lock:
            self._db.execute("DELETE FROM memories WHERE id = ?", (item_id,))
            self._db.commit()

    def clear(self) -> None:
        with self._lock:
            self._db.execute("DELETE FROM memories")
            self._db.commit()

    def count(self) -> int:
        with self._lock:
            return int(self._db.execute("SELECT count(*) FROM memories").fetchone()[0])


class ChromaMemory:
    backend = "chroma"
    enabled = True
    note = "Semantic memory (ChromaDB)."

    def __init__(self, path: Path, max_distance: float = 0.6):
        import chromadb  # imported lazily: optional and slow to import

        path.mkdir(parents=True, exist_ok=True)
        self._client = chromadb.PersistentClient(path=str(path))
        # get_or_create: the original create_collection() crashed on the second run.
        self._col = self._client.get_or_create_collection("agent_memory", metadata={"hnsw:space": "cosine"})
        self._max_distance = max_distance

    def add(self, text: str) -> None:
        if not text.strip():
            return
        # uuid ids: Python's hash() is randomized per process, so it is not a stable id.
        self._col.add(ids=[uuid.uuid4().hex], documents=[text], metadatas=[{"created_at": time.time()}])

    def search(self, query: str, k: int = 3) -> list[MemoryItem]:
        n = min(k, self._col.count())
        if n == 0:  # querying an empty collection errors or warns depending on version
            return []
        res = self._col.query(query_texts=[query], n_results=n)
        items = []
        for id_, doc, meta, dist in zip(res["ids"][0], res["documents"][0], res["metadatas"][0], res["distances"][0]):
            if dist <= self._max_distance:  # drop unrelated memories instead of always injecting k
                items.append(MemoryItem(id_, doc, float((meta or {}).get("created_at", 0)), score=round(1 - dist, 3)))
        return items

    def recent(self, limit: int = 50) -> list[MemoryItem]:
        res = self._col.get(include=["documents", "metadatas"])
        items = [
            MemoryItem(i, d, float((m or {}).get("created_at", 0)))
            for i, d, m in zip(res["ids"], res["documents"], res["metadatas"])
        ]
        return sorted(items, key=lambda x: x.created_at, reverse=True)[:limit]

    def delete(self, item_id: str) -> None:
        self._col.delete(ids=[item_id])

    def clear(self) -> None:
        ids = self._col.get()["ids"]
        if ids:
            self._col.delete(ids=ids)

    def count(self) -> int:
        return self._col.count()


def create_memory(enabled: bool, backend: str, data_dir: Path) -> Memory:
    if not enabled:
        return NullMemory("Memory is turned off (AGENTIC_MEMORY=false).")
    if backend in {"auto", "chroma"}:
        try:
            return ChromaMemory(data_dir / "chroma")
        except ImportError:
            if backend == "chroma":
                return NullMemory("ChromaDB is not installed: pip install 'agentic-ai[memory]'.")
        except Exception as exc:  # corrupted store, missing embedding model download, etc.
            if backend == "chroma":
                return NullMemory(f"ChromaDB failed to start: {exc}")
    return KeywordMemory(data_dir / "memory.db")
