# my-mcp-server (openapi)

OpenAPI-backed MCP server scaffolded by [`create-mcp-server`](https://github.com/swarmclawai/create-mcp-server).

## How it works

1. You drop your OpenAPI 3.0+ spec at `openapi.yaml`.
2. `pnpm run regenerate` converts operations into MCP tool stubs in `src/generated.ts`.
3. You fill in the call body in `src/server.ts` — for each tool, make the real HTTP call to your upstream.

## Run

```bash
pnpm install
pnpm run regenerate   # generate tool stubs from openapi.yaml
pnpm run dev          # hot-reload stdio MCP server
```

## Update your spec

After editing `openapi.yaml`:

```bash
pnpm run regenerate
```

The generator rewrites `src/generated.ts` non-destructively — `server.ts` stays yours.
