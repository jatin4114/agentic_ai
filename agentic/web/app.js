import { renderMarkdown } from "./markdown.js";

/* ------------------------------------------------------------------ helpers */

const $ = (sel, root = document) => root.querySelector(sel);

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "html") el.innerHTML = v; // only used with renderMarkdown output (escaped)
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

const SVG_NS = "http://www.w3.org/2000/svg";
function icon(name, cls) {
  const svg = document.createElementNS(SVG_NS, "svg");
  if (cls) svg.setAttribute("class", cls);
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

const prefsStore = {
  get(key, fallback) {
    try { const v = localStorage.getItem(`agentic.${key}`); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(`agentic.${key}`, JSON.stringify(value)); } catch { /* storage unavailable */ }
  },
};

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json()).detail; } catch { /* not json */ }
    if (Array.isArray(detail)) detail = detail.map((d) => d.msg).join("; ");
    throw new Error(detail || `Request failed (HTTP ${res.status})`);
  }
  return res.status === 204 ? null : res.json();
}

function toast(message, kind = "") {
  const el = h("div", { class: `toast ${kind}`, role: "status" }, icon(kind === "err" ? "alert" : "check"), message);
  $("#toasts").append(el);
  setTimeout(() => el.remove(), 3200);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast("Copied to clipboard"); }
  catch {
    const ta = h("textarea", { style: "position:fixed;opacity:0" });
    ta.value = text; document.body.append(ta); ta.select();
    try { document.execCommand("copy"); toast("Copied to clipboard"); } catch { toast("Copy failed. Select the text manually.", "err"); }
    ta.remove();
  }
}

const fmtBytes = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const fmtDuration = (ms) => (ms == null ? "" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
function fmtWhen(ts) {
  const d = new Date(ts * 1000), now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function fmtAgo(ts) {
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
const sameModel = (a, b) => a === b || a === `${b}:latest` || `${a}:latest` === b;
const summarizeArgs = (args) => {
  if (args == null || args === "") return "";
  if (typeof args !== "object") return String(args);
  return Object.entries(args).map(([k, v]) => `${k}=${typeof v === "string" ? JSON.stringify(v.length > 60 ? v.slice(0, 57) + "…" : v) : JSON.stringify(v)}`).join("  ");
};
const TOOL_ICONS = { calculator: "calculator", web_search: "globe", write_file: "file", read_file: "file", list_files: "folder", current_time: "clock" };

/* -------------------------------------------------------------------- state */

const narrow = () => window.matchMedia("(max-width: 1180px)").matches;
const mobile = () => window.matchMedia("(max-width: 780px)").matches;

const state = {
  status: null,
  conversations: [],
  currentId: null,
  current: null,
  messages: [],
  running: null,
  filter: "",
  prefs: {
    model: prefsStore.get("model", null),
    plan: prefsStore.get("plan", false),
    review: prefsStore.get("review", false),
    memory: prefsStore.get("memory", true),
    inspector: prefsStore.get("inspector", true),
    tab: prefsStore.get("tab", "tools"),
  },
};

const currentModel = () => state.prefs.model || state.current?.model || state.status?.default_model || "phi3";

/* ------------------------------------------------------------------- status */

let statusTimer = null;
async function loadStatus({ manual = false } = {}) {
  const card = $("#status-card");
  card.classList.add("spinning");
  try {
    state.status = await api("/api/status");
  } catch (e) {
    state.status = { ollama: { ok: false, error: `The Agentic server isn't responding: ${e.message}` }, models: [], tools: [], memory: { enabled: false } };
  } finally {
    card.classList.remove("spinning");
  }
  renderStatus();
  renderModelMenu();
  renderBanner();
  renderToggles();
  if (state.prefs.tab === "tools") renderInspector();
  if (!state.messages.length) renderThread();
  if (manual) toast(state.status.ollama.ok ? "Connected to Ollama" : "Ollama is still unreachable", state.status.ollama.ok ? "" : "err");
  clearTimeout(statusTimer);
  statusTimer = setTimeout(loadStatus, state.status.ollama.ok ? 60000 : 15000);
}

function renderStatus() {
  const s = state.status;
  const dot = $("#status-dot");
  dot.className = "dot " + (s.ollama.ok ? (s.models.length ? "ok" : "warn") : "err");
  $("#status-title").textContent = s.ollama.ok ? `Ollama ${s.ollama.version}` : "Ollama offline";
  $("#status-sub").textContent = s.ollama.ok
    ? `${s.models.length} model${s.models.length === 1 ? "" : "s"} · memory ${s.memory.backend}`
    : (s.ollama.host || "not reachable");
}

function renderBanner() {
  const s = state.status, el = $("#banner");
  el.replaceChildren();
  let kind = null, body = null;
  if (!s.ollama.ok) {
    kind = "err";
    body = h("div", { class: "banner-body" }, h("strong", { text: "Can't reach Ollama. " }),
      s.ollama.host ? ["Start it with ", h("code", { text: "ollama serve" }), ` (expected at ${s.ollama.host}), then retry.`] : s.ollama.error);
  } else if (!s.models.length) {
    kind = "warn";
    body = h("div", { class: "banner-body" }, h("strong", { text: "No models installed. " }), "Install one with ", h("code", { text: `ollama pull ${s.default_model}` }), ".");
  } else if (!s.models.some((m) => sameModel(m.name, currentModel()))) {
    kind = "warn";
    body = h("div", { class: "banner-body" }, h("strong", { text: `Model ${currentModel()} isn't installed. ` }), "Run ", h("code", { text: `ollama pull ${currentModel()}` }), " or pick another model from the menu.");
  }
  if (!kind) { el.hidden = true; return; }
  el.className = `banner ${kind === "err" ? "err" : ""}`;
  el.append(icon("alert"), body, h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => loadStatus({ manual: true }) }, icon("refresh"), "Retry"));
  el.hidden = false;
}

/* -------------------------------------------------------------- model menu */

function renderModelMenu() {
  $("#model-name").textContent = currentModel();
  const menu = $("#model-menu");
  menu.replaceChildren(h("div", { class: "menu-label", text: "Installed models" }));
  const models = state.status?.models || [];
  if (!models.length) {
    menu.append(h("div", { class: "menu-empty" },
      state.status?.ollama.ok ? ["No models found. Run ", h("code", { text: "ollama pull llama3.2" }), " to install one."] : "Connect to Ollama to see your models."));
    return;
  }
  for (const m of models) {
    const meta = [m.parameters, m.quantization, m.size ? fmtBytes(m.size) : null].filter(Boolean).join(" · ");
    menu.append(h("button", {
      class: "menu-item", type: "button", role: "option", "aria-selected": String(sameModel(m.name, currentModel())),
      onclick: () => selectModel(m.name),
    }, h("span", { class: "name", text: m.name }), h("span", { class: "meta", text: meta || m.family || "" }), icon("check", "check")));
  }
}

async function selectModel(name) {
  state.prefs.model = name;
  prefsStore.set("model", name);
  closeModelMenu();
  renderModelMenu();
  renderBanner();
  if (state.currentId) {
    try { await api(`/api/conversations/${state.currentId}`, { method: "PATCH", body: JSON.stringify({ model: name }) }); } catch { /* non-critical */ }
  }
  toast(`Model set to ${name}`);
}

function closeModelMenu() { $("#model-menu").hidden = true; $("#model-btn").setAttribute("aria-expanded", "false"); }

/* ----------------------------------------------------------- conversations */

async function loadConversations() {
  try { state.conversations = await api("/api/conversations"); } catch (e) { toast(e.message, "err"); }
  renderConversations();
}

function groupLabel(ts) {
  const d = new Date(ts * 1000), today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = (today - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000;
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return "Previous 7 days";
  if (diff < 30) return "Previous 30 days";
  return "Older";
}

function renderConversations() {
  const list = $("#conv-list");
  list.replaceChildren();
  const q = state.filter.trim().toLowerCase();
  const items = state.conversations.filter((c) => !q || c.title.toLowerCase().includes(q));
  if (!items.length) {
    list.append(h("div", { class: "conv-empty", text: q ? "No conversations match your search." : "Your conversations will appear here." }));
    return;
  }
  let last = null;
  for (const c of items) {
    const label = groupLabel(c.updated_at);
    if (label !== last) { list.append(h("div", { class: "conv-group", text: label })); last = label; }
    list.append(conversationItem(c));
  }
}

function conversationItem(c) {
  const item = h("div", {
    class: `conv-item${c.id === state.currentId ? " active" : ""}`, role: "link", tabindex: "0", title: c.title,
    onclick: (e) => { if (!e.target.closest(".conv-actions") && !e.target.closest("input")) openConversation(c.id); },
    onkeydown: (e) => { if (e.key === "Enter" && e.target === item) openConversation(c.id); },
  });
  const title = h("span", { class: "conv-title", text: c.title });
  const actions = h("div", { class: "conv-actions" },
    h("button", { class: "icon-btn", type: "button", "aria-label": "Rename", title: "Rename", onclick: () => startRename() }, icon("pencil")),
    h("button", { class: "icon-btn danger", type: "button", "aria-label": "Delete", title: "Delete", onclick: () => askDelete() }, icon("trash")));
  item.append(title, actions);

  function startRename() {
    const input = h("input", { class: "conv-rename", value: c.title, "aria-label": "Conversation name", maxlength: "200" });
    title.replaceWith(input); actions.hidden = true; input.focus(); input.select();
    let done = false;
    const finish = async (save) => {
      if (done) return; done = true;
      const value = input.value.trim();
      if (save && value && value !== c.title) await renameConversation(c.id, value);
      else renderConversations();
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); });
    input.addEventListener("blur", () => finish(true));
  }
  function askDelete() {
    item.classList.add("confirming");
    title.textContent = "Delete this conversation?";
    actions.replaceChildren(
      h("button", { class: "icon-btn danger", type: "button", "aria-label": "Confirm delete", title: "Delete", onclick: () => deleteConversation(c.id) }, icon("check")),
      h("button", { class: "icon-btn", type: "button", "aria-label": "Cancel", title: "Cancel", onclick: () => renderConversations() }, icon("x")));
    actions.firstChild.focus();
  }
  return item;
}

async function renameConversation(id, title) {
  try {
    await api(`/api/conversations/${id}`, { method: "PATCH", body: JSON.stringify({ title }) });
    const c = state.conversations.find((x) => x.id === id); if (c) c.title = title;
    if (state.current?.id === id) { state.current.title = title; renderTitle(); }
    toast("Conversation renamed");
  } catch (e) { toast(e.message, "err"); }
  renderConversations();
}

async function deleteConversation(id) {
  try {
    if (state.running && state.currentId === id) stopRun();
    await api(`/api/conversations/${id}`, { method: "DELETE" });
    state.conversations = state.conversations.filter((c) => c.id !== id);
    if (state.currentId === id) newConversation();
    toast("Conversation deleted");
  } catch (e) { toast(e.message, "err"); }
  renderConversations();
}

async function openConversation(id, { quiet = false } = {}) {
  if (state.running) stopRun();
  closeDrawers();
  try {
    const conv = await api(`/api/conversations/${id}`);
    state.currentId = id;
    state.current = conv;
    state.messages = conv.messages;
    if (location.hash !== `#c-${id}`) history.replaceState(null, "", `#c-${id}`);
  } catch (e) {
    if (!quiet) toast(e.message, "err");
    return newConversation();
  }
  renderTitle();
  renderConversations();
  renderThread();
  renderModelMenu();
  if (!mobile()) $("#input").focus();
}

function newConversation() {
  if (state.running) stopRun();
  state.currentId = null;
  state.current = null;
  state.messages = [];
  history.replaceState(null, "", location.pathname);
  closeDrawers();
  renderTitle();
  renderConversations();
  renderThread();
  if (!mobile()) $("#input").focus();
}

function renderTitle() {
  const btn = $("#conv-title");
  btn.textContent = state.current?.title || "New conversation";
  btn.disabled = !state.current;
  document.title = state.current ? `${state.current.title} · Agentic Console` : "Agentic Console";
}

function startHeaderRename() {
  if (!state.current) return;
  const btn = $("#conv-title");
  const input = h("input", { class: "crumb-input", value: state.current.title, "aria-label": "Conversation name", maxlength: "200" });
  btn.hidden = true; btn.after(input); input.focus(); input.select();
  let done = false;
  const finish = async (save) => {
    if (done) return; done = true;
    const v = input.value.trim(); input.remove(); btn.hidden = false;
    if (save && v && v !== state.current.title) await renameConversation(state.current.id, v);
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); });
  input.addEventListener("blur", () => finish(true));
}

/* ------------------------------------------------------------------ thread */

const SUGGESTIONS = [
  { tag: "Calculate", icon: "calculator", text: "What is $12,000 after 7 years at 6.5% interest, compounded monthly?" },
  { tag: "Research", icon: "globe", text: "Search the web for the latest stable Python release and summarize what changed." },
  { tag: "Write a file", icon: "file", text: "Draft a project kickoff checklist and save it to kickoff.md." },
  { tag: "Plan", icon: "plan", text: "Plan a 3-day study schedule for learning FastAPI, then save it to study-plan.md.", plan: true },
];

function renderThread() {
  const inner = $("#thread-inner");
  inner.replaceChildren();
  if (!state.messages.length) { inner.append(welcome()); return; }
  for (const m of state.messages) inner.append(m.role === "user" ? userMessage(m.content) : assistantMessage(m).root);
  scrollToBottom(true);
}

function welcome() {
  const s = state.status;
  const tools = (s?.tools || []).map((t) => h("span", { class: `chip ${t.available ? "" : "off"}`, title: t.available ? t.description : t.unavailable_reason },
    icon(TOOL_ICONS[t.name] || "tool"), t.name));
  return h("div", { class: "welcome" },
    h("div", { class: "welcome-head" },
      h("span", { class: "eyebrow", text: `Agent · ${currentModel()}` }),
      h("h1", { text: "What should the agent work on?" }),
      h("p", { text: "It decides when to use tools, shows every step it takes, and keeps files in your local workspace." })),
    h("div", { class: "suggestions" }, SUGGESTIONS.map((sg) => h("button", {
      class: "suggestion", type: "button",
      onclick: () => {
        if (sg.plan && !state.prefs.plan) setPref("plan", true);
        const input = $("#input"); input.value = sg.text; autosize(); updateComposer(); input.focus();
      },
    }, h("span", { class: "suggestion-tag" }, icon(sg.icon), sg.tag), h("span", { class: "suggestion-text", text: sg.text })))),
    tools.length ? h("div", { class: "capabilities" }, tools) : null);
}

function userMessage(text) {
  return h("div", { class: "msg msg-user" }, h("div", { class: "bubble", text }));
}

function assistantMessage(msg, { live = false } = {}) {
  const view = {
    trace: msg.trace ? [...msg.trace] : [],
    text: msg.content || "",
    status: live ? "running" : (msg.status || "complete"),
    statusText: "Starting",
    duration: (msg.trace || []).find((t) => t.type === "done")?.duration_ms ?? null,
    model: msg.model || state.current?.model || currentModel(),
    created: msg.created_at || Date.now() / 1000,
    traceOpen: live,
  };
  const root = h("div", { class: "msg msg-assistant" });
  const head = h("div", { class: "msg-head" },
    h("span", { class: "avatar" }, icon("logo")), h("span", { class: "msg-name", text: "Agent" }),
    h("span", { class: "msg-meta", text: `${view.model} · ${fmtWhen(view.created)}` }));
  const traceSlot = h("div");
  const liveEl = h("div", { class: "live" }, h("span", { class: "spinner" }), h("span", { text: "Starting" }));
  const answer = h("div", { class: "answer" });
  const notice = h("div");
  const foot = h("div", { class: "msg-foot" });
  root.append(head, traceSlot, liveEl, answer, notice, foot);

  let raf = 0;
  const api_ = {
    root, view,
    renderAnswer() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        answer.innerHTML = renderMarkdown(view.text);
        answer.classList.toggle("streaming", view.status === "running" && !!view.text);
        answer.hidden = !view.text;
        scrollToBottom();
      });
    },
    renderTrace() { traceSlot.replaceChildren(...traceView(view, () => api_.renderTrace())); },
    renderChrome() {
      const running = view.status === "running";
      liveEl.hidden = !running || !!view.text;
      liveEl.lastChild.textContent = view.statusText;
      notice.replaceChildren();
      const err = view.trace.find((t) => t.type === "error");
      if (view.status === "error" || err) {
        notice.append(h("div", { class: "callout" }, icon("alert"), h("div", { text: err?.message || view.error || "The run failed." })));
      } else if (view.status === "stopped") {
        notice.append(h("div", { class: "callout muted" }, icon("stop"), h("div", { text: view.text ? "Stopped. The partial answer above was saved." : "Stopped before an answer was written." })));
      }
      foot.replaceChildren();
      if (!running && view.text) {
        foot.append(h("button", { class: "icon-btn", type: "button", title: "Copy answer", "aria-label": "Copy answer", onclick: () => copyText(view.text) }, icon("copy")));
        if (view.duration != null) foot.append(h("span", { class: "msg-meta", text: fmtDuration(view.duration) }));
      }
    },
    renderAll() { api_.renderTrace(); api_.renderChrome(); api_.renderAnswer(); },
  };
  api_.renderAll();
  return api_;
}

function traceView(view, rerender) {
  const steps = [];
  const results = Object.fromEntries(view.trace.filter((t) => t.type === "tool_result").map((t) => [t.id, t]));
  let toolCalls = 0;
  for (const ev of view.trace) {
    if (ev.type === "memory") {
      steps.push(step("memory", "", h("span", { class: "step-desc", text: `Recalled ${ev.items.length} related memor${ev.items.length === 1 ? "y" : "ies"}` }),
        h("pre", { class: "step-out", text: ev.items.map((m) => m.text).join("\n\n———\n\n") })));
    } else if (ev.type === "plan") {
      steps.push(step("plan", "", h("span", { class: "step-desc", text: `Plan · ${ev.steps.length} steps` }),
        h("ol", { class: "plan-list" }, ev.steps.map((s) => h("li", { text: s })))));
    } else if (ev.type === "tool_call") {
      toolCalls++;
      const res = results[ev.id];
      const cls = !res ? (view.status === "running" ? "running" : "err") : res.ok ? "ok" : "err";
      const chip = !res ? (view.status === "running" ? h("span", { class: "chip accent" }, "running") : h("span", { class: "chip err" }, "no result"))
        : h("span", { class: `chip ${res.ok ? "ok" : "err"}` }, res.ok ? "ok" : "error");
      steps.push(step(TOOL_ICONS[ev.tool] || "tool", cls,
        h("div", { class: "step-line" }, h("span", { class: "step-name", text: ev.tool }), h("span", { class: "step-args", text: summarizeArgs(ev.args), title: summarizeArgs(ev.args) }), chip,
          res ? h("span", { class: "step-dur", text: fmtDuration(res.duration_ms) }) : null),
        ev.thought ? h("div", { class: "step-thought", text: ev.thought }) : null,
        res ? h("pre", { class: "step-out", text: res.output || "(no output)" }) : null));
    } else if (ev.type === "review") {
      steps.push(step("shield", ev.verdict === "good" ? "ok" : "",
        h("div", { class: "step-line" }, h("span", { class: "step-desc", text: "Self-review" }),
          h("span", { class: `chip ${ev.verdict === "good" ? "ok" : "warn"}` }, ev.verdict === "good" ? "approved" : "revised")),
        ev.feedback ? h("div", { class: "step-thought", text: ev.feedback }) : null));
    }
  }
  if (!steps.length) return [];

  const statusChip = {
    running: h("span", { class: "chip accent" }, "running"),
    complete: h("span", { class: "chip ok" }, icon("check"), "completed"),
    error: h("span", { class: "chip err" }, "failed"),
    stopped: h("span", { class: "chip" }, "stopped"),
  }[view.status] || h("span", { class: "chip" }, view.status);
  const parts = [`${steps.length} step${steps.length === 1 ? "" : "s"}`];
  if (toolCalls) parts.push(`${toolCalls} tool call${toolCalls === 1 ? "" : "s"}`);
  if (view.duration != null) parts.push(fmtDuration(view.duration));

  const box = h("div", { class: `trace${view.traceOpen ? " open" : ""}` },
    h("button", {
      class: "trace-head", type: "button", "aria-expanded": String(view.traceOpen),
      onclick: () => { view.traceOpen = !view.traceOpen; rerender(); },
    }, icon("chevron-right", "chev"), h("span", { class: "trace-title", text: "Run trace" }), h("span", { class: "trace-summary", text: parts.join(" · ") }), statusChip),
    h("div", { class: "trace-body" }, steps));
  return [box];

  function step(iconName, cls, ...body) {
    return h("div", { class: `step ${cls}` }, h("span", { class: "step-icon" }, icon(iconName)), h("div", { class: "step-main" }, body));
  }
}

let stickToBottom = true;
function scrollToBottom(force = false) {
  const t = $("#thread");
  if (force || stickToBottom) t.scrollTop = t.scrollHeight;
}

/* ------------------------------------------------------------------- run */

async function send(text) {
  text = text.trim();
  if (!text || state.running) return;
  const input = $("#input");
  input.value = ""; autosize();

  if (!state.currentId) {
    try {
      const conv = await api("/api/conversations", { method: "POST", body: JSON.stringify({ model: currentModel() }) });
      state.currentId = conv.id; state.current = { ...conv, messages: [] };
      state.conversations.unshift({ ...conv, message_count: 0 });
      history.replaceState(null, "", `#c-${conv.id}`);
      renderTitle(); renderConversations();
    } catch (e) { toast(e.message, "err"); input.value = text; autosize(); return; }
  }

  if (!state.messages.length) $("#thread-inner").replaceChildren();
  state.messages.push({ role: "user", content: text });
  $("#thread-inner").append(userMessage(text));
  const live = assistantMessage({ role: "assistant", content: "", model: currentModel() }, { live: true });
  $("#thread-inner").append(live.root);
  stickToBottom = true; scrollToBottom(true);

  const controller = new AbortController();
  state.running = { controller, live, conversationId: state.currentId };
  updateComposer();

  let touchedFiles = false;
  try {
    const res = await fetch(`/api/conversations/${state.currentId}/messages`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
      body: JSON.stringify({ content: text, model: currentModel(), plan: state.prefs.plan, review: state.prefs.review, memory: state.prefs.memory && !!state.status?.memory?.enabled }),
    });
    if (!res.ok) {
      let detail = ""; try { detail = (await res.json()).detail; } catch { /* ignore */ }
      throw new Error(typeof detail === "string" && detail ? detail : `Request failed (HTTP ${res.status})`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, idx); buf = buf.slice(idx + 2);
        for (const line of chunk.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          let ev; try { ev = JSON.parse(line.slice(6)); } catch { continue; }
          if (ev.type === "tool_result" && ev.tool === "write_file" && ev.ok) touchedFiles = true;
          handleEvent(ev, live);
        }
      }
    }
    if (live.view.status === "running") live.view.status = live.view.trace.some((t) => t.type === "error") ? "error" : "complete";
  } catch (e) {
    if (e.name === "AbortError") live.view.status = "stopped";
    else { live.view.status = "error"; live.view.error = e.message; }
  } finally {
    live.view.traceOpen = live.view.status !== "complete";
    live.renderAll();
    state.messages.push({ role: "assistant", content: live.view.text, trace: live.view.trace, status: live.view.status });
    state.running = null;
    updateComposer();
    loadConversations();
    loadStatus(); // memory count and model list may have changed
    if (touchedFiles) { toast("File saved to workspace"); if (state.prefs.tab === "files") renderInspector(); }
    if (state.prefs.tab === "memory") renderInspector();
  }
}

function handleEvent(ev, live) {
  const v = live.view;
  switch (ev.type) {
    case "start":
      if (state.current && ev.title && ev.title !== state.current.title) {
        state.current.title = ev.title;
        const c = state.conversations.find((x) => x.id === ev.conversation_id); if (c) c.title = ev.title;
        renderTitle(); renderConversations();
      }
      return;
    case "status": v.statusText = ev.text; live.renderChrome(); return;
    case "token": v.text += ev.text; live.renderChrome(); live.renderAnswer(); return;
    case "answer_reset": v.text = ""; v.statusText = "Revising answer"; live.renderAnswer(); live.renderChrome(); return;
    case "done":
      v.text = ev.content; v.duration = ev.duration_ms; v.status = "complete";
      v.trace.push({ type: "done", duration_ms: ev.duration_ms });
      live.renderAll(); return;
    case "error": v.trace.push(ev); v.status = "error"; live.renderAll(); return;
    default: v.trace.push(ev); live.renderTrace(); scrollToBottom();
  }
}

function stopRun() {
  if (state.running) state.running.controller.abort();
}

/* ----------------------------------------------------------------- composer */

function autosize() {
  const ta = $("#input");
  ta.style.height = "auto";
  ta.style.height = Math.min(ta.scrollHeight, 240) + "px";
}

function updateComposer() {
  const running = !!state.running;
  $("#send").hidden = running;
  $("#stop").hidden = !running;
  $("#send").disabled = !$("#input").value.trim();
}

function setPref(key, value) {
  state.prefs[key] = value;
  prefsStore.set(key, value);
  renderToggles();
}

function renderToggles() {
  for (const key of ["plan", "review", "memory"]) {
    const btn = $(`#opt-${key}`);
    const memoryOff = key === "memory" && state.status && !state.status.memory?.enabled;
    btn.disabled = !!memoryOff;
    btn.setAttribute("aria-pressed", String(!memoryOff && !!state.prefs[key]));
    if (memoryOff) btn.title = state.status.memory.note || "Memory is unavailable";
  }
}

/* ---------------------------------------------------------------- inspector */

function setInspector(open) {
  state.prefs.inspector = open;
  if (!narrow()) prefsStore.set("inspector", open);
  $("#app").classList.toggle("no-inspector", !open);
  $("#inspector-toggle").setAttribute("aria-pressed", String(open));
  updateScrim();
  if (open) renderInspector();
}

function setTab(tab) {
  state.prefs.tab = tab;
  prefsStore.set("tab", tab);
  for (const t of document.querySelectorAll(".tab")) t.setAttribute("aria-selected", String(t.dataset.tab === tab));
  renderInspector();
}

let inspectorSeq = 0;
async function renderInspector() {
  if (!state.prefs.inspector) return;
  const body = $("#inspector-body");
  const seq = ++inspectorSeq;
  const tab = state.prefs.tab;
  let content;
  try {
    content = tab === "files" ? await filesPanel() : tab === "memory" ? await memoryPanel() : toolsPanel();
  } catch (e) {
    content = [h("div", { class: "callout" }, icon("alert"), h("div", { text: e.message }))];
  }
  if (seq !== inspectorSeq) return; // a newer render started
  body.replaceChildren(...content);
}

function toolsPanel() {
  const s = state.status;
  if (!s) return [h("div", { class: "live" }, h("span", { class: "spinner" }), "Loading")];
  const kv = (k, v) => [h("dt", { text: k }), h("dd", { text: v, title: v })];
  return [
    h("div", { class: "panel" },
      h("div", { class: "section-head" }, h("span", { class: "section-title", text: "Runtime" }),
        h("span", { class: `chip ${s.ollama.ok ? "ok" : "err"}` }, s.ollama.ok ? "online" : "offline")),
      h("dl", { class: "kv" },
        kv("Model", currentModel()),
        kv("Ollama", s.ollama.ok ? `v${s.ollama.version}` : "unreachable"),
        kv("Endpoint", s.ollama.host || "—"),
        kv("Max steps", String(s.max_steps ?? "—")),
        kv("Memory", s.memory.enabled ? `${s.memory.backend} · ${s.memory.count}` : "off"))),
    h("div", { class: "section-head" }, h("span", { class: "section-title", text: `Tools · ${s.tools.filter((t) => t.available).length} available` })),
    h("div", { class: "list" }, s.tools.map((t) => h("div", { class: "row" },
      h("span", { class: `row-icon ${t.available ? "accent" : ""}` }, icon(TOOL_ICONS[t.name] || "tool")),
      h("div", { class: "row-main" },
        h("div", { class: "row-title" }, h("span", { text: t.name }), h("span", { class: `chip ${t.available ? "ok" : ""}` }, t.available ? "ready" : "unavailable")),
        h("div", { class: "row-desc", text: t.available ? t.description : t.unavailable_reason }))))),
  ];
}

async function filesPanel() {
  const files = await api("/api/files");
  const head = h("div", { class: "section-head" }, h("span", { class: "section-title", text: `Workspace · ${files.length} file${files.length === 1 ? "" : "s"}` }),
    h("button", { class: "icon-btn", type: "button", title: "Refresh", "aria-label": "Refresh files", onclick: renderInspector }, icon("refresh")));
  const note = h("p", { class: "section-note" }, "Files the agent saves live in ", h("code", { text: state.status?.workspace || "the workspace folder" }), ".");
  if (!files.length) return [head, h("div", { class: "empty" }, icon("folder"), "No files yet. Ask the agent to save something, for example “save a summary to notes.md”."), note];
  return [head, h("div", { class: "list" }, files.map((f) => {
    const url = `/api/files/${f.name.split("/").map(encodeURIComponent).join("/")}`;
    return h("div", { class: "row" },
      h("span", { class: "row-icon" }, icon("file")),
      h("div", { class: "row-main" }, h("div", { class: "row-title" }, h("span", { text: f.name, title: f.name })),
        h("div", { class: "row-desc", text: `${fmtBytes(f.size)} · ${fmtAgo(f.modified)}` })),
      h("div", { class: "row-actions" },
        h("button", { class: "icon-btn", type: "button", title: "Preview", "aria-label": `Preview ${f.name}`, onclick: () => previewFile(f.name, url) }, icon("eye")),
        h("a", { class: "icon-btn", href: `${url}?download=true`, title: "Download", "aria-label": `Download ${f.name}` }, icon("download")),
        confirmButton(`Delete ${f.name}`, async () => {
          await api(url, { method: "DELETE" }); toast(`Deleted ${f.name}`); renderInspector();
        })));
  })), note];
}

async function memoryPanel() {
  const s = state.status;
  const data = await api("/api/memory");
  const head = h("div", { class: "section-head" }, h("span", { class: "section-title", text: `Long-term memory · ${data.items.length}` }),
    data.items.length ? h("button", { class: "btn btn-danger btn-sm", type: "button", onclick: (e) => confirmClear(e.currentTarget) }, icon("trash"), "Clear all") : null);
  const note = h("p", { class: "section-note", text: s?.memory?.note || "" });
  if (!data.enabled) return [h("div", { class: "empty" }, icon("memory"), s?.memory?.note || "Memory is turned off.")];
  if (!data.items.length) return [head, h("div", { class: "empty" }, icon("memory"), "Nothing remembered yet. Completed answers are saved here when Memory is on."), note];
  return [head, note, h("div", { class: "list" }, data.items.map((m) => h("div", { class: "row" },
    h("div", { class: "row-main" }, h("div", { class: "memory-text", text: m.text }), h("div", { class: "row-desc", text: fmtAgo(m.created_at) })),
    h("div", { class: "row-actions" }, confirmButton("Forget this memory", async () => {
      await api(`/api/memory/${encodeURIComponent(m.id)}`, { method: "DELETE" }); toast("Memory removed"); renderInspector();
    })))))];

  function confirmClear(btn) {
    const row = h("div", { class: "confirm-row" }, "Delete all memories?",
      h("button", { class: "btn btn-danger solid btn-sm", type: "button", onclick: async () => {
        try { await api("/api/memory", { method: "DELETE" }); toast("Memory cleared"); } catch (e) { toast(e.message, "err"); }
        loadStatus(); renderInspector();
      } }, "Delete all"),
      h("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: renderInspector }, "Cancel"));
    btn.replaceWith(row);
  }
}

function confirmButton(label, action) {
  let armed = false, timer = 0;
  const btn = h("button", { class: "icon-btn danger", type: "button", title: label, "aria-label": label }, icon("trash"));
  btn.addEventListener("click", async () => {
    if (!armed) {
      armed = true; btn.replaceChildren(icon("check")); btn.title = "Click again to confirm"; btn.style.color = "var(--err)";
      timer = setTimeout(() => { armed = false; btn.replaceChildren(icon("trash")); btn.title = label; btn.style.color = ""; }, 3000);
      return;
    }
    clearTimeout(timer);
    try { await action(); } catch (e) { toast(e.message, "err"); }
  });
  return btn;
}

async function previewFile(name, url) {
  const modal = $("#file-modal");
  $("#file-modal-name").textContent = name;
  $("#file-modal-download").href = `${url}?download=true`;
  $("#file-modal-body").textContent = "Loading…";
  modal.showModal();
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load file (HTTP ${res.status})`);
    $("#file-modal-body").textContent = await res.text();
  } catch (e) { $("#file-modal-body").textContent = e.message; }
}

/* ------------------------------------------------------------------- shell */

function effectiveTheme() {
  const t = document.documentElement.dataset.theme;
  if (t) return t;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
function renderThemeIcon() {
  const btn = $("#theme-toggle");
  btn.replaceChildren(icon(effectiveTheme() === "dark" ? "sun" : "moon"));
  btn.title = effectiveTheme() === "dark" ? "Switch to light theme" : "Switch to dark theme";
}

function updateScrim() {
  const sidebarOpen = $("#app").classList.contains("sidebar-open") && mobile();
  const inspectorOverlay = state.prefs.inspector && narrow();
  $("#scrim").hidden = !(sidebarOpen || inspectorOverlay);
}
function closeDrawers() {
  $("#app").classList.remove("sidebar-open");
  if (narrow() && state.prefs.inspector) setInspector(false);
  updateScrim();
}

function bind() {
  const input = $("#input");
  $("#composer").addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });
  input.addEventListener("input", () => { autosize(); updateComposer(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); }
  });
  $("#stop").addEventListener("click", stopRun);
  $("#new-chat").addEventListener("click", newConversation);
  $("#conv-search").addEventListener("input", (e) => { state.filter = e.target.value; renderConversations(); });
  $("#conv-title").addEventListener("click", startHeaderRename);
  $("#status-card").addEventListener("click", () => loadStatus({ manual: true }));

  for (const key of ["plan", "review", "memory"]) {
    $(`#opt-${key}`).addEventListener("click", () => setPref(key, !state.prefs[key]));
  }

  $("#model-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    const menu = $("#model-menu");
    menu.hidden = !menu.hidden;
    $("#model-btn").setAttribute("aria-expanded", String(!menu.hidden));
    if (!menu.hidden) loadStatus();
  });
  document.addEventListener("click", (e) => { if (!e.target.closest("#model-picker")) closeModelMenu(); });

  $("#theme-toggle").addEventListener("click", () => {
    const next = effectiveTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("agentic.theme", next); } catch { /* ignore */ }
    renderThemeIcon();
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", renderThemeIcon);

  $("#inspector-toggle").addEventListener("click", () => setInspector(!state.prefs.inspector));
  $("#close-inspector").addEventListener("click", () => setInspector(false));
  for (const t of document.querySelectorAll(".tab")) t.addEventListener("click", () => setTab(t.dataset.tab));

  $("#open-sidebar").addEventListener("click", () => { $("#app").classList.add("sidebar-open"); updateScrim(); });
  $("#close-sidebar").addEventListener("click", closeDrawers);
  $("#scrim").addEventListener("click", closeDrawers);

  $("#file-modal-close").addEventListener("click", () => $("#file-modal").close());
  $("#file-modal").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  $("#thread").addEventListener("scroll", () => {
    const t = $("#thread");
    stickToBottom = t.scrollHeight - t.scrollTop - t.clientHeight < 80;
  });
  $("#thread").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-copy]");
    if (btn) copyText(btn.closest(".codeblock").querySelector("code").textContent);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (state.running && document.activeElement === input) stopRun();
      closeModelMenu();
      if ($("#app").classList.contains("sidebar-open")) closeDrawers();
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "o") { e.preventDefault(); newConversation(); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (mobile()) $("#app").classList.add("sidebar-open"); $("#conv-search").focus(); }
  });
  window.addEventListener("resize", updateScrim);
  window.addEventListener("hashchange", () => {
    const id = location.hash.startsWith("#c-") ? location.hash.slice(3) : null;
    if (id && id !== state.currentId) openConversation(id);
  });
}

async function init() {
  bind();
  renderThemeIcon();
  renderToggles();
  for (const t of document.querySelectorAll(".tab")) t.setAttribute("aria-selected", String(t.dataset.tab === state.prefs.tab));
  setInspector(state.prefs.inspector && !narrow());
  renderTitle();
  renderThread();
  updateComposer();
  await Promise.all([loadStatus(), loadConversations()]);
  const id = location.hash.startsWith("#c-") ? location.hash.slice(3) : null;
  if (id) openConversation(id, { quiet: true });
}

init();
