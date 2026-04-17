#!/usr/bin/env node
// Standalone scaffolder bin. Usage: npx -p @swarmclawai/create-mcp-server create-mcp-server <dir>
import path from "node:path";
import process from "node:process";
import { scaffold, AVAILABLE_TEMPLATES, type TemplateId } from "./scaffold.js";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const force = args.includes("--force");
  const templateIdx = args.findIndex((a) => a === "--template" || a === "-t");
  const templateArg = templateIdx >= 0 ? args[templateIdx + 1] : undefined;
  const positional = args.filter((a, i) => {
    if (a.startsWith("--") || a === "-t") return false;
    if (templateIdx >= 0 && i === templateIdx + 1) return false;
    return true;
  });
  const targetArg = positional[0] ?? ".";
  const target = path.resolve(targetArg);
  const name = path.basename(target);

  if (templateArg && !AVAILABLE_TEMPLATES.includes(templateArg as TemplateId)) {
    const msg = `unknown template '${templateArg}'. Available: ${AVAILABLE_TEMPLATES.join(", ")}`;
    if (json) process.stdout.write(JSON.stringify({ ok: false, error: { code: "E_VALIDATION", message: msg } }) + "\n");
    else process.stderr.write(`error: ${msg}\n`);
    process.exit(1);
  }

  try {
    const result = await scaffold({
      target,
      name,
      force,
      template: (templateArg as TemplateId | undefined) ?? "basic",
    });
    if (json) {
      process.stdout.write(JSON.stringify({ ok: true, data: result }) + "\n");
    } else {
      process.stderr.write(
        `scaffolded ${result.files.length} files into ${result.target} (template: ${result.template})\n`
      );
      if (result.skipped.length > 0) {
        process.stderr.write(
          `  skipped ${result.skipped.length} existing files (use --force to overwrite)\n`
        );
      }
      process.stderr.write(
        `\nNext steps:\n  cd ${path.relative(process.cwd(), result.target) || "."}\n  pnpm install\n  pnpm run dev\n`
      );
    }
    process.exit(0);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (json) {
      process.stdout.write(JSON.stringify({ ok: false, error: { code: "E_VALIDATION", message } }) + "\n");
    } else {
      process.stderr.write(`error: ${message}\n`);
    }
    process.exit(1);
  }
}

main();
