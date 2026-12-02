import pytest

from agentic.tools import ToolError, build_default_tools, calculate, resolve_in_workspace


@pytest.mark.parametrize("expr,expected", [
    ("2 + 2", "4"),
    ("(12.5 * 4) / 3", "16.6666666667"),
    ("2^10", "1024"),
    ("sqrt(16) + factorial(5)", "124"),
    ("10 // 3", "3"),
    ("-3 ** 2", "-9"),
    ("round(pi, 2)", "3.14"),
    ("15 × 4 =", "60"),
    ("0.1 + 0.2", "0.3"),
])
def test_calculator_math(expr, expected):
    assert calculate(expr) == expected


@pytest.mark.parametrize("expr", [
    "__import__('os').system('echo hacked')",
    "open('/etc/passwd').read()",
    "(1).__class__",
    "[1, 2, 3]",
    "'a' * 3",
    "lambda: 1",
    "x + 1",
    "True + 1",
])
def test_calculator_rejects_code(expr):
    with pytest.raises(ToolError):
        calculate(expr)


@pytest.mark.parametrize("expr", ["9 ** 9 ** 9", "10 ** 100000", "factorial(100000)", "1/0", "sqrt(-1)"])
def test_calculator_guards(expr):
    with pytest.raises(ToolError):
        calculate(expr)


@pytest.mark.parametrize("name", ["../escape.txt", "a/../../x", "..", "", "   "])
def test_workspace_rejects_escape(workspace, name):
    with pytest.raises(ToolError):
        resolve_in_workspace(workspace, name)


def test_absolute_paths_stay_in_workspace(workspace):
    # A leading slash is treated as workspace-relative (models often write "/notes.md").
    path = resolve_in_workspace(workspace, "/etc/passwd")
    assert workspace.resolve() in path.parents


def test_file_tools_roundtrip(workspace):
    reg = build_default_tools(workspace, web_search=False)
    assert "Saved" in reg.get("write_file").run({"filename": "notes/todo.md", "content": "one"})
    reg.get("save").run({"filename": "notes/todo.md", "content": "two", "mode": "append"})
    assert reg.get("read_file").run("notes/todo.md") == "one\ntwo"
    assert "notes/todo.md" in reg.get("list_files").run(None)
    with pytest.raises(ToolError):
        reg.get("read_file").run({"filename": "missing.md"})


def test_registry_aliases_and_arg_normalization(workspace):
    reg = build_default_tools(workspace, web_search=False)
    assert reg.get("CALC").name == "calculator"
    assert reg.get("calculator").run("6*7") == "42"           # bare string -> first param
    assert reg.get("calculator").run({"input": "6*7"}) == "42"  # wrong key -> first param
    with pytest.raises(ToolError):
        reg.get("calculator").run({})


def test_search_unavailable_is_reported(workspace):
    reg = build_default_tools(workspace, web_search=False)
    tool = reg.get("search")
    assert not tool.available
    with pytest.raises(ToolError):
        tool.run("news")
    assert "web_search" not in reg.prompt_block()
