"""Pull a JSON object out of model output that may contain prose or code fences."""

from __future__ import annotations

import json
import re
from typing import Any

_FENCE = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL | re.IGNORECASE)
_decoder = json.JSONDecoder()


def extract_json(text: str) -> dict[str, Any] | None:
    """Return the first JSON object found in `text`, or None.

    Handles nested objects (unlike a `\\{[^{}]*\\}` regex), code fences, and
    leading/trailing chatter.
    """
    if not text:
        return None
    text = text.strip()
    candidates = [text] + [m.group(1).strip() for m in _FENCE.finditer(text)]
    for candidate in candidates:
        try:
            value = json.loads(candidate)
            if isinstance(value, dict):
                return value
        except ValueError:
            pass
    for idx, ch in enumerate(text):
        if ch != "{":
            continue
        try:
            value, _ = _decoder.raw_decode(text, idx)
        except ValueError:
            continue
        if isinstance(value, dict):
            return value
    return None
