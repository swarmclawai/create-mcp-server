#!/usr/bin/env node
import path from "node:path";
import process from "node:process";
import { promises as fs } from "node:fs";
import { serve } from "@hono/node-server";
import { Command, InvalidArgumentError } from "commander";
import { scaffold, AVAILABLE_TEMPLATES, type TemplateId } from "./scaffold.js";
import { convertOpenApiFile, formatGeneratedFile } from "./openapi.js";
import { buildInspector } from "./inspector.js";

const PKG_VERSION = "0.1.0";
const OK = 0;
const USER_ERROR = 1;
const INTERNAL_ERROR = 2;

interface GlobalFlags {
  json?: boolean;
  quiet?: boolean;
  verbose?: boolean;
  cwd?: string;
}

function successJson(data: unknown): void {
  process.stdout.write(JSON.stringify({ ok: true, data }) + "\n");
}

function errorJson(code: string, message: string): void {
  process.stdout.write(JSON.stringify({ ok: false, error: { code, message } }) + "\n");
}

function log(msg: string, flags: GlobalFlags): void {
  if (flags.quiet) return;
  process.stderr.write(msg + "\n");
}

function mergeFlags(cmd: Command): GlobalFlags {
  let current: Command | null = cmd;
  const merged: Record<string, unknown> = {};
  while (current) {
    Object.assign(merged, current.opts());
    current = current.parent;
  }
  return merged as GlobalFlags;
}

function resolveArg(arg: string, flags: GlobalFlags): string {
  if (path.isAbsolute(arg)) return arg;
  return path.resolve(flags.cwd ? path.resolve(flags.cwd) : process.cwd(), arg);
}

function exitUserOrInternal(err: unknown, flags: GlobalFlags): never {
  const message = err instanceof Error ? err.message : String(err);
  const looksUserCaused =
    /unknown template|not empty|ENOENT|required|parse|invalid|YAML|JSON|config/i.test(message);
  const code = looksUserCaused ? USER_ERROR : INTERNAL_ERROR;
  if (flags.json) errorJson(looksUserCaused ? "E_VALIDATION" : "E_INTERNAL", message);
  else process.stderr.write(`error: ${message}\n`);
  process.exit(code);
}

function buildProgram(): Command {
  const program = new Command();
  program
    .name("mcp-server")
    .description(
      "Framework-layer DX for MCP: scaffold, dev, OpenAPI-to-MCP, inspector UI, publish. Built for agents."
    )
    .version(PKG_VERSION)
    .option("--json", "emit machine-readable JSON on stdout")
    .option("--quiet", "suppress stderr logs")
    .option("--verbose", "print verbose logs on stderr")
    .option("--cwd <path>", "override working directory for relative paths");

  program
    .command("create")
    .description("scaffold a new MCP server project")
    .argument("[dir]", "target directory (default: .)", ".")
    .option("-t, --template <id>", `template id (${AVAILABLE_TEMPLATES.join("|")})`, (v) => {
      if (!AVAILABLE_TEMPLATES.includes(v as TemplateId)) {
        throw new InvalidArgumentError(
          `unknown template '${v}'. Choose one of: ${AVAILABLE_TEMPLATES.join(", ")}`
        );
      }
      return v as TemplateId;
    })
    .option("--name <name>", "package.json name for the new server")
    .option("--force", "merge on top of existing files")
    .action(async (dir: string, _opts, cmd: Command) => {
      const flags = mergeFlags(cmd);
      const opts = cmd.opts<{ template?: TemplateId; name?: string; force?: boolean }>();
      try {
        const target = resolveArg(dir, flags);
        const result = await scaffold({
          target,
          template: opts.template,
          name: opts.name ?? path.basename(target),
          force: opts.force,
        });
        if (flags.json) successJson(result);
        else {
          log(
            `scaffolded ${result.files.length} files into ${result.target} (template: ${result.template})`,
            flags
          );
          if (result.skipped.length > 0) {
            log(`  skipped ${result.skipped.length} existing files (use --force to overwrite)`, flags);
          }
          log(`\nNext steps:\n  cd ${path.relative(process.cwd(), result.target) || "."}\n  pnpm install\n  pnpm run dev`, flags);
        }
        process.exit(OK);
      } catch (err) {
        exitUserOrInternal(err, flags);
      }
    });

  program
    .command("openapi-to-mcp")
    .description("convert an OpenAPI spec into a generated.ts with MCP tool stubs")
    .argument("<spec>", "path to openapi.yaml or .json")
    .option("--out <path>", "output TypeScript file (default: src/generated.ts)")
    .option("--write", "write the file to disk (otherwise print to stdout)")
    .action(async (spec: string, _opts, cmd: Command) => {
      const flags = mergeFlags(cmd);
      const opts = cmd.opts<{ out?: string; write?: boolean }>();
      try {
        const specPath = resolveArg(spec, flags);
        const conversion = await convertOpenApiFile(specPath);
        const code = formatGeneratedFile(conversion);
        const outRel = opts.out ?? "src/generated.ts";
        const outPath = resolveArg(outRel, flags);

        if (opts.write) {
          await fs.mkdir(path.dirname(outPath), { recursive: true });
          await fs.writeFile(outPath, code, "utf8");
          if (flags.json) successJson({ out: outPath, toolCount: conversion.tools.length });
          else log(`wrote ${conversion.tools.length} tool(s) to ${outPath}`, flags);
        } else if (flags.json) {
          successJson({ toolCount: conversion.tools.length, tools: conversion.tools, code });
        } else {
          process.stdout.write(code);
        }
        process.exit(OK);
      } catch (err) {
        exitUserOrInternal(err, flags);
      }
    });

  program
    .command("inspector")
    .description("run a local web UI that invokes tools on a stdio MCP server")
    .option("-c, --command <cmd>", "executable (default: node)", "node")
    .option("-a, --args <args...>", "arguments passed to the executable")
    .option("-p, --port <n>", "port to serve the inspector on", (v) => {
      const n = Number.parseInt(v, 10);
      if (!Number.isFinite(n) || n < 1 || n > 65535) {
        throw new InvalidArgumentError("port must be between 1 and 65535");
      }
      return n;
    })
    .action(async (_opts, cmd: Command) => {
      const flags = mergeFlags(cmd);
      const opts = cmd.opts<{ command: string; args?: string[]; port?: number }>();
      try {
        const port = opts.port ?? 4310;
        const command = opts.command;
        const args = opts.args ?? ["dist/server.js"];
        const inspector = await buildInspector({ command, args });
        await inspector.connect().catch(() => {
          // We still want to serve the page so the user sees the failure.
        });
        serve({ fetch: inspector.app.fetch, port }, (info: { port: number }) => {
          log(`inspector on http://localhost:${info.port}`, flags);
          if (flags.json) successJson({ url: `http://localhost:${info.port}` });
        });
      } catch (err) {
        exitUserOrInternal(err, flags);
      }
    });

  program
    .command("templates")
    .description("list available templates")
    .action((_opts, cmd: Command) => {
      const flags = mergeFlags(cmd);
      if (flags.json) successJson({ templates: AVAILABLE_TEMPLATES });
      else for (const t of AVAILABLE_TEMPLATES) process.stdout.write(t + "\n");
      process.exit(OK);
    });

  program
    .command("help-agents")
    .description("print machine-readable CLI catalog (for coding agents)")
    .action(() => {
      const catalog = {
        name: "mcp-server",
        version: PKG_VERSION,
        globals: [
          { name: "--json", type: "boolean" },
          { name: "--quiet", type: "boolean" },
          { name: "--verbose", type: "boolean" },
          { name: "--cwd", type: "path" },
        ],
        commands: [
          {
            name: "create",
            description: "scaffold a new MCP server project",
            args: [{ name: "dir", required: false, type: "path", default: "." }],
            flags: [
              { name: "--template", type: "enum", values: AVAILABLE_TEMPLATES },
              { name: "--name", type: "string" },
              { name: "--force", type: "boolean" },
            ],
            returns: {
              ok: "boolean",
              data: { target: "path", template: "string", files: "path[]", skipped: "path[]" },
            },
          },
          {
            name: "openapi-to-mcp",
            description: "convert an OpenAPI spec into MCP tool stubs",
            args: [{ name: "spec", required: true, type: "path" }],
            flags: [
              { name: "--out", type: "path", default: "src/generated.ts" },
              { name: "--write", type: "boolean" },
            ],
            returns: {
              ok: "boolean",
              data: { toolCount: "number", tools: "GeneratedTool[]", code: "string" },
            },
          },
          {
            name: "inspector",
            description: "serve a local inspector UI for a stdio MCP server",
            args: [],
            flags: [
              { name: "--command", type: "string", default: "node" },
              { name: "--args", type: "string[]", default: ["dist/server.js"] },
              { name: "--port", type: "number", default: 4310 },
            ],
            returns: { ok: "boolean", data: { url: "string" } },
          },
          {
            name: "templates",
            description: "list available templates",
            args: [],
            flags: [],
            returns: { ok: "boolean", data: { templates: AVAILABLE_TEMPLATES } },
          },
        ],
        fileConventions: {
          scaffoldedBin: "dist/server.js after `pnpm run build` in a scaffolded project",
          openapiInput: "YAML or JSON OpenAPI 3.0+",
        },
      };
      process.stdout.write(JSON.stringify({ ok: true, data: catalog }) + "\n");
      process.exit(OK);
    });

  return program;
}

async function main(): Promise<void> {
  const program = buildProgram();
  try {
    await program.parseAsync(process.argv);
  } catch (err) {
    const flags = program.opts<GlobalFlags>();
    if (err instanceof InvalidArgumentError) {
      if (flags.json) errorJson("E_VALIDATION", err.message);
      else process.stderr.write(`error: ${err.message}\n`);
      process.exit(USER_ERROR);
    }
    exitUserOrInternal(err, flags);
  }
}

main();
