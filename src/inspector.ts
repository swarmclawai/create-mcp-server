import { Hono } from "hono";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";

export interface InspectorOptions {
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
}

export interface InspectorState {
  connected: boolean;
  tools: Tool[];
  lastError?: string;
}

export interface Inspector {
  app: Hono;
  state: InspectorState;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
}

export async function buildInspector(opts: InspectorOptions): Promise<Inspector> {
  const app = new Hono();
  const state: InspectorState = { connected: false, tools: [] };
  let client: Client | undefined;
  let transport: StdioClientTransport | undefined;

  async function connect(): Promise<void> {
    transport = new StdioClientTransport({
      command: opts.command,
      args: opts.args,
      env: opts.env,
      cwd: opts.cwd,
    });
    client = new Client(
      { name: "mcp-server-inspector", version: "0.1.0" },
      { capabilities: {} }
    );
    try {
      await client.connect(transport);
      const list = await client.listTools();
      state.tools = list.tools;
      state.connected = true;
      state.lastError = undefined;
    } catch (err) {
      state.connected = false;
      state.lastError = err instanceof Error ? err.message : String(err);
      throw err;
    }
  }

  async function disconnect(): Promise<void> {
    try {
      await client?.close();
    } catch {
      // ignore
    }
    state.connected = false;
  }

  app.get("/api/state", (c) => c.json(state));

  app.post("/api/call-tool", async (c) => {
    if (!client) return c.json({ ok: false, error: "not connected" }, 400);
    const body = (await c.req.json()) as { name?: string; arguments?: Record<string, unknown> };
    if (!body.name) return c.json({ ok: false, error: "missing name" }, 400);
    try {
      const res = await client.callTool({
        name: body.name,
        arguments: body.arguments ?? {},
      });
      return c.json({ ok: true, result: res });
    } catch (err) {
      return c.json(
        { ok: false, error: err instanceof Error ? err.message : String(err) },
        500
      );
    }
  });

  app.get("/", (c) => c.html(renderHtml(opts)));

  return { app, state, connect, disconnect };
}

// The inspector UI is injected as plain HTML, but every piece of content that
// could originate from the user's MCP server (tool names, descriptions, schemas)
// is set client-side via textContent / JSON.stringify — never raw interpolation.
// This keeps a hostile or buggy downstream server from XSS'ing the dev-only page.
function renderHtml(opts: InspectorOptions): string {
  const cmd = [opts.command, ...(opts.args ?? [])].join(" ");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>mcp-server inspector</title>
<style>
  body { font: 14px/1.45 ui-sans-serif, system-ui, sans-serif; max-width: 920px; margin: 2rem auto; padding: 0 1rem; }
  h1 { margin-bottom: 0; } h2 { margin-top: 2rem; }
  code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  pre { background: #0b1020; color: #e6edf3; padding: 12px; border-radius: 6px; overflow: auto; white-space: pre-wrap; }
  .tool { border: 1px solid #e2e2e2; border-radius: 6px; padding: 12px 14px; margin: 10px 0; }
  .tool summary { cursor: pointer; font-weight: 600; }
  textarea { width: 100%; font-family: ui-monospace, monospace; min-height: 80px; }
  button { padding: 6px 12px; border-radius: 6px; border: 1px solid #999; background: #f5f5f5; cursor: pointer; }
  .status { font-size: 12px; color: #555; }
  .bad { color: #b00; }
</style>
</head>
<body>
<h1>mcp-server inspector</h1>
<p class="status">attached to: <code id="cmd"></code></p>
<div id="root">loading…</div>

<script type="module">
const CMD = ${JSON.stringify(cmd)};
document.getElementById("cmd").textContent = CMD;

function el(tag, opts) {
  const n = document.createElement(tag);
  if (opts && opts.text !== undefined) n.textContent = String(opts.text);
  if (opts && opts.cls) n.className = opts.cls;
  if (opts && opts.id) n.id = opts.id;
  if (opts && opts.attrs) for (const k of Object.keys(opts.attrs)) n.setAttribute(k, opts.attrs[k]);
  return n;
}

const root = document.getElementById("root");

async function load() {
  root.replaceChildren();
  const res = await fetch("/api/state");
  const state = await res.json();
  if (!state.connected) {
    const p = el("p", { cls: "bad", text: "not connected: " + (state.lastError || "unknown") });
    root.appendChild(p);
    return;
  }
  root.appendChild(el("h2", { text: state.tools.length + " tool(s)" }));
  for (const tool of state.tools) {
    const det = el("details", { cls: "tool" });
    det.appendChild(el("summary", { text: tool.name }));
    if (tool.description) det.appendChild(el("p", { text: tool.description }));
    det.appendChild(el("p", { text: "inputSchema" }));
    det.appendChild(el("pre", { text: JSON.stringify(tool.inputSchema || {}, null, 2) }));
    det.appendChild(el("p", { text: "arguments (JSON)" }));
    const ta = el("textarea", { id: "ta-" + tool.name, text: "{}" });
    det.appendChild(ta);
    const btnRow = el("p");
    const btn = el("button", { text: "call tool", attrs: { "data-tool": tool.name } });
    btnRow.appendChild(btn);
    det.appendChild(btnRow);
    det.appendChild(el("pre", { id: "out-" + tool.name, text: "(no response yet)" }));
    root.appendChild(det);
  }
  for (const btn of root.querySelectorAll("button[data-tool]")) {
    btn.addEventListener("click", async () => {
      const name = btn.getAttribute("data-tool");
      const ta = document.getElementById("ta-" + name);
      const out = document.getElementById("out-" + name);
      let args;
      try { args = JSON.parse(ta.value || "{}"); }
      catch (e) { out.textContent = "bad JSON: " + e.message; return; }
      const r = await fetch("/api/call-tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, arguments: args }),
      });
      out.textContent = JSON.stringify(await r.json(), null, 2);
    });
  }
}
load();
</script>
</body></html>`;
}
