import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type TemplateId = "basic" | "http" | "openapi";

export const AVAILABLE_TEMPLATES: TemplateId[] = ["basic", "http", "openapi"];

export interface ScaffoldOptions {
  target: string;
  template?: TemplateId;
  name?: string;
  force?: boolean;
}

export interface ScaffoldResult {
  target: string;
  template: TemplateId;
  files: string[];
  skipped: string[];
}

export function resolveTemplatesRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "templates");
}

export async function scaffold(opts: ScaffoldOptions): Promise<ScaffoldResult> {
  const template: TemplateId = opts.template ?? "basic";
  if (!AVAILABLE_TEMPLATES.includes(template)) {
    throw new Error(
      `unknown template '${template}'. Available: ${AVAILABLE_TEMPLATES.join(", ")}`
    );
  }
  const src = path.join(resolveTemplatesRoot(), template);
  const target = path.resolve(opts.target);

  await fs.mkdir(target, { recursive: true });

  if (!opts.force) {
    const existing = await fs.readdir(target).catch(() => []);
    if (existing.length > 0) {
      throw new Error(
        `target ${target} is not empty — re-run with --force to merge on top`
      );
    }
  }

  const files: string[] = [];
  const skipped: string[] = [];
  await copyTree(src, target, files, skipped, Boolean(opts.force));

  if (opts.name) {
    const pkgPath = path.join(target, "package.json");
    const raw = await fs.readFile(pkgPath, "utf8");
    const pkg = JSON.parse(raw) as Record<string, unknown>;
    pkg.name = opts.name;
    if (pkg.bin && typeof pkg.bin === "object") {
      const bin = pkg.bin as Record<string, string>;
      const remapped: Record<string, string> = {};
      for (const [k, v] of Object.entries(bin)) {
        remapped[k === "my-mcp-server" ? opts.name : k] = v;
      }
      pkg.bin = remapped;
    }
    await fs.writeFile(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");
  }

  return { target, template, files, skipped };
}

async function copyTree(
  src: string,
  dest: string,
  files: string[],
  skipped: string[],
  force: boolean
): Promise<void> {
  const entries = await fs.readdir(src, { withFileTypes: true });
  await fs.mkdir(dest, { recursive: true });
  for (const entry of entries) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyTree(s, d, files, skipped, force);
      continue;
    }
    const exists = await fs
      .stat(d)
      .then(() => true)
      .catch(() => false);
    if (exists && !force) {
      skipped.push(d);
      continue;
    }
    const body = await fs.readFile(s);
    await fs.writeFile(d, body);
    files.push(d);
  }
}
