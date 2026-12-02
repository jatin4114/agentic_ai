# Review of the original prototype

This records what was wrong with the first version (`AI/projects/agent.py`, `planner.py`, `critic.py`, `memory.py`) and how the rewrite fixes it.

## Bugs and risks found

| # | Severity | Problem | Fix |
|---|---|---|---|
| 1 | Critical | `calculator` ran `eval()` on model output: remote code execution (`__import__('os').system(...)`). | Whitelisting AST evaluator with limits on exponent, factorial and length (`tools.calculate`). |
| 2 | High | Memory used `chromadb.Client()` (in-memory), so it was lost every run. `create_collection` would also crash if the collection already existed. | `PersistentClient` + `get_or_create_collection`, or a SQLite FTS5 keyword store when ChromaDB isn't installed. |
| 3 | High | Memory ids came from `hash(text)`. Python randomizes string hashes per process, so ids weren't stable, and identical text collided. | `uuid4` ids. |
| 4 | High | `recall_memory` asked for 2 results from a possibly empty collection (error or warning depending on version) and always injected them, related or not. | Clamp to the collection size; drop matches above a distance threshold. |
| 5 | High | `planner.create_plan` called `json.loads` without error handling, so any malformed model output crashed the CLI. | Robust JSON extraction + JSON mode + normalization of dict-shaped steps. |
| 6 | High | Plan steps ran as separate `run_agent` calls with no shared context, so step 2 never saw step 1's result. | The plan guides a single agent loop that carries every tool result forward. |
| 7 | High | Tool results were returned raw and never given back to the model, so the agent couldn't chain tools or explain a result. | Decide → act → observe loop (up to `AGENTIC_MAX_STEPS`), then a final streamed answer grounded in the observations. |
| 8 | Medium | The critic could "improve" a tool result (e.g. calculator output `4`) into made-up prose, and the improve call didn't include the question. | The critic reviews only final answers, sees the question and tool evidence, and defaults to keeping the answer when its output is unparseable. |
| 9 | Medium | `web_search` returned fabricated text ("AI is growing rapidly in 2026") presented as results. | Real DuckDuckGo search via `ddgs`; when it's missing, the tool is marked unavailable and hidden from the model. |
| 10 | Medium | The JSON regex `\{[^{}]*\}` failed on any nested JSON (e.g. tool args). | `jsonutil.extract_json` using `raw_decode`, fences and retries. |
| 11 | Medium | Ollama not running, a missing model, Ctrl-C and Ctrl-D all ended in a traceback. | `LLMError` with actionable messages ("run `ollama pull phi3`"); graceful CLI exit. |
| 12 | Medium | `save_to_file` wrote `output.txt` in whatever the current directory was, with no size limit. | Workspace-confined read/write/list tools with a 1 MB limit. |
| 13 | Low | `agent_foundations/test_llm.py` is not a test, but pytest would collect it and call Ollama at import. | Renamed to `hello_ollama.py`. |
| 14 | Low | Model name hard-coded in 5 places; imports only worked from inside `AI/projects`; no dependencies list, README or tests. | Installable package with config via env/`.env`, `pyproject.toml`, README, 50+ tests and CI. |
| 15 | Low | No conversation history: each turn only saw vector-recalled snippets. | SQLite conversation store; recent turns are sent with each request. |

## What was added

- Web console (FastAPI + server-sent events + vanilla JS, no build step) with streaming answers, live run traces, conversation history, model picker, workspace and memory inspectors, dark mode and a mobile layout.
- `agentic serve | chat | doctor` CLI.
- Stop button that cancels a run and keeps the partial answer.
- Test suite that runs without Ollama (scripted fake model) and a GitHub Actions workflow.

## Possible next steps

- Native Ollama tool calling for models that support it (fewer JSON-format failures on small models).
- Optional API token for deployments beyond localhost.
- A `fetch_url` tool with SSRF protection to read pages found by search.
- Regenerate/edit-and-resend for messages.
