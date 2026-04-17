# Contributing

## Local dev

```bash
pnpm install
pnpm run build
pnpm run test
pnpm run typecheck
```

## Adding a template

1. Create `templates/<id>/` with a minimal, working MCP server project. Keep dependencies pinned to `^`.
2. Add the id to `AVAILABLE_TEMPLATES` in `src/scaffold.ts`.
3. Add an integration test in `tests/scaffold.test.ts` that validates the key files land.
4. Document the template in the README table and in `AGENTS.md`.

The scaffolder renames `package.json#name` and the `bin` key when `--name` is passed — follow the naming convention of the `basic` template so the rename logic continues to work.

## Extending openapi-to-mcp

The generator lives in `src/openapi.ts`. A few invariants to preserve:

- **Path parameters are always required.** The spec sometimes omits `required: true` on path params, but MCP tools have to receive them.
- **Tool names must collide-handle deterministically.** We suffix `_2`, `_3`, etc. Tests assert this.
- **Bodies are surfaced as a single `body` property**, not unpacked per-field. This keeps stubs simple to hand-edit.

If you're adding advanced schema resolution (`$ref`), keep the core generator synchronous and pure — add an async pre-pass for resolution so tests can still feed plain YAML strings.

## Style

- No new runtime deps without a reason.
- Stderr for logs, stdout for data.
- Every command must support `--json` and update the `help-agents` catalog.
- Keep the CLI non-interactive.

## Commit style

```
scaffold: add deno template
openapi: deduplicate collision names with _N suffix
inspector: escape tool names in the DOM rendering
```
