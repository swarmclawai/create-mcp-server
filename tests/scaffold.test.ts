import { describe, it, expect, beforeEach } from "vitest";
import path from "node:path";
import os from "node:os";
import { promises as fs } from "node:fs";
import { scaffold, AVAILABLE_TEMPLATES } from "../src/scaffold.js";

describe("scaffold", () => {
  let tmp: string;
  beforeEach(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), "cms-scaffold-"));
  });

  it("lists the three templates we ship", () => {
    expect(AVAILABLE_TEMPLATES).toEqual(["basic", "http", "openapi"]);
  });

  it("scaffolds the basic template into an empty directory", async () => {
    const target = path.join(tmp, "my-server");
    const result = await scaffold({ target, template: "basic" });
    expect(result.files.length).toBeGreaterThan(3);
    expect(result.template).toBe("basic");
    const pkg = JSON.parse(
      await fs.readFile(path.join(target, "package.json"), "utf8")
    ) as { name: string; dependencies: Record<string, string> };
    expect(pkg.name).toBe("my-mcp-server");
    expect(pkg.dependencies["@modelcontextprotocol/sdk"]).toBeDefined();
    const server = await fs.readFile(path.join(target, "src", "server.ts"), "utf8");
    expect(server).toContain("StdioServerTransport");
  });

  it("scaffolds the openapi template with a placeholder spec", async () => {
    const target = path.join(tmp, "oa-server");
    const result = await scaffold({ target, template: "openapi" });
    expect(result.template).toBe("openapi");
    const spec = await fs.readFile(path.join(target, "openapi.yaml"), "utf8");
    expect(spec).toContain("openapi: 3.0.3");
    const generated = await fs.readFile(path.join(target, "src", "generated.ts"), "utf8");
    expect(generated).toContain("GeneratedTool");
  });

  it("renames the package and its bin key when --name is set", async () => {
    const target = path.join(tmp, "renamed");
    await scaffold({ target, name: "my-cool-server", template: "basic" });
    const pkg = JSON.parse(
      await fs.readFile(path.join(target, "package.json"), "utf8")
    ) as { name: string; bin: Record<string, string> };
    expect(pkg.name).toBe("my-cool-server");
    expect(pkg.bin["my-cool-server"]).toBeDefined();
    expect(pkg.bin["my-mcp-server"]).toBeUndefined();
  });

  it("refuses to copy into a non-empty directory without --force", async () => {
    const target = path.join(tmp, "existing");
    await fs.mkdir(target, { recursive: true });
    await fs.writeFile(path.join(target, "existing.txt"), "hi");
    await expect(scaffold({ target, template: "basic" })).rejects.toThrow(/not empty/);
  });

  it("rejects an unknown template id", async () => {
    const target = path.join(tmp, "bogus");
    // @ts-expect-error on purpose
    await expect(scaffold({ target, template: "nope" })).rejects.toThrow(/unknown template/);
  });
});
