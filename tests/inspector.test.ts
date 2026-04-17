import { describe, it, expect } from "vitest";
import { buildInspector } from "../src/inspector.js";

describe("inspector (isolated)", () => {
  it("serves / with the rendered UI shell", async () => {
    const insp = await buildInspector({ command: "true", args: [] });
    const res = await insp.app.request("/");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("mcp-server inspector");
    expect(html).toContain("/api/state");
  });

  it("/api/state reflects the initial disconnected state", async () => {
    const insp = await buildInspector({ command: "true", args: [] });
    const res = await insp.app.request("/api/state");
    const body = (await res.json()) as { connected: boolean; tools: unknown[] };
    expect(body.connected).toBe(false);
    expect(body.tools).toEqual([]);
  });

  it("/api/call-tool refuses to run when no client is connected", async () => {
    const insp = await buildInspector({ command: "true", args: [] });
    const res = await insp.app.request("/api/call-tool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "x", arguments: {} }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toMatch(/not connected/);
  });
});
