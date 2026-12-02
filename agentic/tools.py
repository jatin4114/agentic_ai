"""Tools the agent can call.

Every tool takes keyword arguments and returns a string. Tools raise `ToolError`
for problems the model (and the user) should see.
"""

from __future__ import annotations

import ast
import math
import operator
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Callable


class ToolError(Exception):
    """A tool failed with a message that is safe to show the model and the user."""


@dataclass
class Tool:
    name: str
    description: str
    params: dict[str, str]  # name -> description
    func: Callable[..., str]
    required: tuple[str, ...] = ()
    aliases: tuple[str, ...] = ()
    available: bool = True
    unavailable_reason: str = ""

    def normalize_args(self, raw: Any) -> dict[str, Any]:
        """Accept a dict, a bare string, or nothing, and map it onto declared params."""
        if raw is None or raw == "":
            args: dict[str, Any] = {}
        elif isinstance(raw, dict):
            args = {k: v for k, v in raw.items() if k in self.params}
            if not args and len(raw) == 1 and len(self.params) >= 1:
                # Model used the wrong key name; map the single value onto the first param.
                first = (self.required or tuple(self.params))[0]
                args = {first: next(iter(raw.values()))}
        else:
            if not self.params:
                args = {}
            else:
                first = (self.required or tuple(self.params))[0]
                args = {first: raw if isinstance(raw, str) else str(raw)}
        missing = [p for p in self.required if args.get(p) in (None, "")]
        if missing:
            raise ToolError(f"Missing required argument(s) for {self.name}: {', '.join(missing)}")
        return args

    def run(self, raw_args: Any) -> str:
        if not self.available:
            raise ToolError(self.unavailable_reason or f"{self.name} is not available.")
        return self.func(**self.normalize_args(raw_args))

    def spec(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "description": self.description,
            "params": self.params,
            "required": list(self.required),
            "available": self.available,
            "unavailable_reason": self.unavailable_reason,
        }


@dataclass
class ToolRegistry:
    tools: dict[str, Tool] = field(default_factory=dict)

    def register(self, tool: Tool) -> None:
        self.tools[tool.name] = tool

    def get(self, name: str) -> Tool | None:
        key = (name or "").strip().lower().replace("-", "_").replace(" ", "_")
        if key in self.tools:
            return self.tools[key]
        for tool in self.tools.values():
            if key in tool.aliases:
                return tool
        return None

    def specs(self) -> list[dict[str, Any]]:
        return [t.spec() for t in self.tools.values()]

    def prompt_block(self) -> str:
        lines = []
        for t in self.tools.values():
            if not t.available:
                continue
            args = ", ".join(f'"{k}": {v}' for k, v in t.params.items()) or "none"
            lines.append(f"- {t.name}: {t.description} Args: {{{args}}}")
        return "\n".join(lines)


# ---------------------------------------------------------------------------
# Calculator: a whitelisting AST evaluator (replaces the original eval()).
# ---------------------------------------------------------------------------

_BIN_OPS: dict[type, Callable[[Any, Any], Any]] = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
    ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod, ast.Pow: operator.pow,
}
_UNARY_OPS: dict[type, Callable[[Any], Any]] = {ast.UAdd: operator.pos, ast.USub: operator.neg}


def _factorial(n: Any) -> int:
    if not float(n).is_integer() or n < 0:
        raise ToolError("factorial needs a non-negative whole number")
    if n > 1000:
        raise ToolError("factorial input is too large (max 1000)")
    return math.factorial(int(n))


_FUNCS: dict[str, Callable[..., Any]] = {
    "abs": abs, "round": round, "min": min, "max": max,
    "sqrt": math.sqrt, "exp": math.exp, "log": math.log, "log10": math.log10, "log2": math.log2,
    "sin": math.sin, "cos": math.cos, "tan": math.tan,
    "asin": math.asin, "acos": math.acos, "atan": math.atan,
    "floor": math.floor, "ceil": math.ceil, "factorial": _factorial,
    "radians": math.radians, "degrees": math.degrees,
}
_CONSTS = {"pi": math.pi, "e": math.e, "tau": math.tau}


def _safe_pow(base: Any, exp: Any) -> Any:
    if isinstance(exp, (int, float)) and abs(exp) > 10_000:
        raise ToolError("exponent is too large")
    if isinstance(base, int) and isinstance(exp, int) and exp > 0:
        if base.bit_length() * exp > 100_000:
            raise ToolError("result is too large")
    return operator.pow(base, exp)


def _eval_node(node: ast.AST) -> Any:
    if isinstance(node, ast.Expression):
        return _eval_node(node.body)
    if isinstance(node, ast.Constant):
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise ToolError("only numbers are allowed")
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in _BIN_OPS:
        left, right = _eval_node(node.left), _eval_node(node.right)
        if isinstance(node.op, ast.Pow):
            return _safe_pow(left, right)
        return _BIN_OPS[type(node.op)](left, right)
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
        return _UNARY_OPS[type(node.op)](_eval_node(node.operand))
    if isinstance(node, ast.Name) and node.id in _CONSTS:
        return _CONSTS[node.id]
    if (
        isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and node.func.id in _FUNCS
        and not node.keywords
    ):
        return _FUNCS[node.func.id](*[_eval_node(a) for a in node.args])
    raise ToolError(f"unsupported expression element: {type(node).__name__}")


def _format_number(value: Any) -> str:
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            raise ToolError("result is not a finite number")
        if value.is_integer() and abs(value) < 1e15:
            return str(int(value))
        return f"{value:.12g}"
    return str(value)


def calculate(expression: str) -> str:
    expr = str(expression).strip()
    expr = expr.replace("^", "**").replace("×", "*").replace("÷", "/").replace("−", "-")
    if expr.endswith("="):
        expr = expr[:-1]
    if not expr:
        raise ToolError("empty expression")
    if len(expr) > 300:
        raise ToolError("expression is too long (max 300 characters)")
    try:
        tree = ast.parse(expr, mode="eval")
    except SyntaxError as exc:
        raise ToolError(f"could not parse expression: {expr}") from exc
    try:
        return _format_number(_eval_node(tree))
    except ZeroDivisionError as exc:
        raise ToolError("division by zero") from exc
    except (ValueError, OverflowError, TypeError) as exc:
        raise ToolError(f"math error: {exc}") from exc


# ---------------------------------------------------------------------------
# Workspace files: every path is confined to the workspace directory.
# ---------------------------------------------------------------------------

MAX_FILE_BYTES = 1_000_000
MAX_READ_CHARS = 20_000


def resolve_in_workspace(workspace: Path, filename: str) -> Path:
    name = str(filename or "").strip().replace("\\", "/")
    if not name:
        raise ToolError("a filename is required")
    if "\x00" in name:
        raise ToolError("invalid filename")
    root = workspace.resolve()
    target = (root / name.lstrip("/")).resolve()
    if target != root and root not in target.parents:
        raise ToolError("files must stay inside the workspace folder")
    if target == root:
        raise ToolError("a filename is required")
    return target


def make_file_tools(workspace: Path) -> list[Tool]:
    workspace.mkdir(parents=True, exist_ok=True)

    def write_file(filename: str = "notes.md", content: str = "", mode: str = "overwrite") -> str:
        path = resolve_in_workspace(workspace, filename or "notes.md")
        text = content if isinstance(content, str) else str(content)
        mode = (mode or "overwrite").lower()
        if mode not in {"overwrite", "append"}:
            raise ToolError("mode must be 'overwrite' or 'append'")
        existing = path.stat().st_size if (mode == "append" and path.exists()) else 0
        if existing + len(text.encode()) > MAX_FILE_BYTES:
            raise ToolError("file would exceed the 1 MB limit")
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a" if mode == "append" else "w", encoding="utf-8") as fh:
            if mode == "append" and existing and not text.startswith("\n"):
                fh.write("\n")
            fh.write(text)
        rel = path.relative_to(workspace.resolve()).as_posix()
        verb = "Appended" if mode == "append" else "Saved"
        return f"{verb} {len(text)} characters to {rel}"

    def read_file(filename: str) -> str:
        path = resolve_in_workspace(workspace, filename)
        if not path.is_file():
            raise ToolError(f"no file named {filename} in the workspace")
        text = path.read_text(encoding="utf-8", errors="replace")
        if len(text) > MAX_READ_CHARS:
            return text[:MAX_READ_CHARS] + f"\n…[truncated, {len(text)} characters total]"
        return text

    def list_files() -> str:
        root = workspace.resolve()
        files = sorted(p for p in root.rglob("*") if p.is_file())
        if not files:
            return "The workspace is empty."
        return "\n".join(f"{p.relative_to(root).as_posix()} ({p.stat().st_size} bytes)" for p in files[:200])

    return [
        Tool(
            name="write_file",
            description="Save text to a file in the user's workspace. Use only when the user asks to save, write or export something.",
            params={"filename": "file name such as notes.md", "content": "the text to write",
                    "mode": "'overwrite' (default) or 'append'"},
            func=write_file, required=("content",), aliases=("save", "save_file", "write"),
        ),
        Tool(
            name="read_file",
            description="Read a text file from the user's workspace.",
            params={"filename": "file name in the workspace"},
            func=read_file, required=("filename",), aliases=("open_file", "read"),
        ),
        Tool(
            name="list_files",
            description="List files in the user's workspace.",
            params={}, func=list_files, aliases=("ls", "files"),
        ),
    ]


# ---------------------------------------------------------------------------
# Web search (DuckDuckGo via the optional `ddgs` package) and time.
# ---------------------------------------------------------------------------

def _load_ddgs() -> Any:
    try:
        from ddgs import DDGS  # type: ignore
        return DDGS
    except ImportError:
        pass
    try:
        from duckduckgo_search import DDGS  # type: ignore
        return DDGS
    except ImportError:
        return None


def make_search_tool(enabled: bool = True) -> Tool:
    ddgs_cls = _load_ddgs() if enabled else None

    def web_search(query: str, max_results: int = 5) -> str:
        try:
            n = max(1, min(int(max_results), 8))
        except (TypeError, ValueError):
            n = 5
        try:
            with ddgs_cls() as ddgs:  # type: ignore[misc]
                results = list(ddgs.text(str(query), max_results=n))
        except Exception as exc:  # network/rate-limit errors from the library
            raise ToolError(f"web search failed: {exc}") from exc
        if not results:
            return f"No results found for '{query}'."
        lines = []
        for i, r in enumerate(results, 1):
            title = r.get("title", "").strip()
            url = r.get("href") or r.get("url") or ""
            body = (r.get("body") or "").strip()
            lines.append(f"{i}. {title}\n   {url}\n   {body}")
        return "\n".join(lines)

    if not enabled:
        reason = "Web search is turned off (AGENTIC_WEB_SEARCH=false)."
    elif ddgs_cls is None:
        reason = "Web search needs the `ddgs` package: pip install 'agentic-ai[search]'."
    else:
        reason = ""
    return Tool(
        name="web_search",
        description="Search the web for current events or facts you are not sure about.",
        params={"query": "search terms", "max_results": "number of results, 1-8 (default 5)"},
        func=web_search, required=("query",), aliases=("search", "google", "web"),
        available=not reason, unavailable_reason=reason,
    )


def current_time() -> str:
    now = datetime.now().astimezone()
    return now.strftime("%A, %d %B %Y, %H:%M:%S %Z (UTC%z)")


def build_default_tools(workspace: Path, web_search: bool = True) -> ToolRegistry:
    registry = ToolRegistry()
    registry.register(Tool(
        name="calculator",
        description="Evaluate a math expression exactly. Supports + - * / // % ** and sqrt, log, sin, cos, pi, e, factorial, round, min, max.",
        params={"expression": "the expression, e.g. (12.5 * 4) / 3"},
        func=calculate, required=("expression",), aliases=("calc", "math", "calculate"),
    ))
    registry.register(make_search_tool(web_search))
    for tool in make_file_tools(workspace):
        registry.register(tool)
    registry.register(Tool(
        name="current_time",
        description="Get the current local date and time.",
        params={}, func=current_time, aliases=("time", "date", "now", "datetime"),
    ))
    return registry
