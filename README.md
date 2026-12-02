# Agentic Console

A local, tool-using AI agent for [Ollama](https://ollama.com) models, with a web console and a terminal CLI.

The agent decides when to use tools, feeds their results back into its reasoning, and shows every step in a run trace. Everything runs on your machine: models, conversations, memory and files.

- **Tools**: a safe calculator, web search (DuckDuckGo), file read/write/list confined to a workspace folder, and the current time.
- **Plan mode** breaks multi-step requests into a plan before acting.
- **Self-review** has the model check its answer and revise it when something is wrong.
- **Long-term memory** recalls related notes from earlier conversations (semantic with ChromaDB, or keyword search with no extra dependencies).
- **Web console**: streaming answers, live run traces, conversation history, model picker, workspace and memory inspectors, light and dark themes, mobile layout.

![Agentic Console, light theme](docs/screenshots/console-light.png)
![Agentic Console, dark theme](docs/screenshots/console-dark.png)

## Quick start

```bash
# 1. Install and start Ollama, then pull a model
ollama pull llama3.2          # or phi3, qwen2.5, mistral …

# 2. Install Agentic (Python 3.10+)
python -m venv .venv && source .venv/bin/activate
pip install -e ".[all]"       # or: pip install -e .   (core only)

# 3. Check your setup
agentic doctor

# 4. Open the console at http://localhost:8000
agentic serve --open
```

Prefer the terminal? `agentic chat --model llama3.2 --plan`

| Extra | Adds |
|---|---|
| `.[search]` | Web search via `ddgs` |
| `.[memory]` | Semantic memory via ChromaDB (downloads an ~80 MB embedding model on first use) |
| `.[all]` | Both |
| `.[dev]` | pytest, for running the test suite |

## Choosing a model

Small models work, but tool use is more reliable with larger ones. In rough order of tool-calling reliability: `qwen2.5:7b`, `llama3.1:8b`, `llama3.2:3b`, `phi3`. Pick a model per conversation from the menu in the top bar, or set the default with `AGENTIC_MODEL`.

## Configuration

Set environment variables, or put them in a `.env` file in the directory you run from (see `.env.example`).

| Variable | Default | Meaning |
|---|---|---|
| `OLLAMA_HOST` | `http://localhost:11434` | Ollama server URL |
| `AGENTIC_MODEL` | `phi3` | Default model |
| `AGENTIC_DATA_DIR` | `~/.agentic` | Conversations database, memory and workspace |
| `AGENTIC_MAX_STEPS` | `6` | Maximum tool calls per request |
| `AGENTIC_HISTORY_MESSAGES` | `12` | Earlier messages sent with each request |
| `AGENTIC_MEMORY` | `true` | Turn long-term memory on or off |
| `AGENTIC_MEMORY_BACKEND` | `auto` | `auto` (ChromaDB if installed), `chroma` or `keyword` |
| `AGENTIC_WEB_SEARCH` | `true` | Turn the web search tool on or off |
| `AGENTIC_REQUEST_TIMEOUT` | `180` | Seconds to wait for a model response |
| `AGENTIC_TOOL_TIMEOUT` | `30` | Seconds before a tool call is abandoned |
| `AGENTIC_HOST` / `AGENTIC_PORT` | `127.0.0.1` / `8000` | Web server bind address |

Files the agent writes go to `<data dir>/workspace`. Paths outside it are rejected.

## Security

- The server binds to `127.0.0.1` and has **no authentication**. Anyone who can reach the port can chat and write files in the workspace. Only bind to another address (`agentic serve --host 0.0.0.0`) on a trusted network or behind an authenticating proxy.
- The calculator parses expressions with a whitelist and never calls `eval`.
- File tools cannot leave the workspace. Workspace files are served as plain text, so saved HTML cannot run in the console.
- Web search results are untrusted text and may try to steer the model. Treat answers based on them with care.

## How a request runs

```
recall memory ─▶ plan (optional) ─▶ decide ─▶ tool ─▶ observe ─┐
                                      ▲                         │  up to AGENTIC_MAX_STEPS
                                      └─────────────────────────┘
                                   ─▶ stream answer ─▶ self-review (optional) ─▶ save memory
```

Each decision is a JSON-mode call (`{"action": "calculator", "args": {...}}` or `{"action": "respond"}`), so it works with any Ollama model, including ones without native tool calling. Tool results are fed back to the model, and the final answer is streamed as normal Markdown.

## API

The console is a client of a small JSON API you can script against:

| Method & path | Purpose |
|---|---|
| `GET /api/status` | Ollama health, installed models, tools, memory backend |
| `GET/POST /api/conversations` | List or create conversations |
| `GET/PATCH/DELETE /api/conversations/{id}` | Read, rename or delete one |
| `POST /api/conversations/{id}/messages` | Send a message; streams server-sent events |
| `GET /api/files`, `GET/DELETE /api/files/{name}` | Workspace files |
| `GET/DELETE /api/memory`, `DELETE /api/memory/{id}` | Long-term memory |

Interactive docs are at `/docs` while the server runs.

## Development

```bash
pip install -e ".[dev]"
pytest
```

The tests use a scripted fake model, so they don't need Ollama.

```
agentic/
  agent.py      decide → act → observe loop, streaming answer, review
  tools.py      tool registry, safe calculator, workspace files, web search
  llm.py        async Ollama client with actionable errors
  memory.py     ChromaDB and SQLite keyword memory
  planner.py    plan generation        critic.py   answer review
  store.py      SQLite conversations   server.py   FastAPI app + SSE
  cli.py        serve / chat / doctor  web/        the console (no build step)
tests/          pytest suite
```

See [docs/REVIEW.md](docs/REVIEW.md) for the review of the original prototype and what changed.
