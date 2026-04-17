# my-mcp-server

Scaffolded by [`create-mcp-server`](https://github.com/swarmclawai/create-mcp-server).

## Run

```bash
pnpm install
pnpm run dev       # hot-reload stdio server
# or
pnpm run build
pnpm run start
```

## Wire into Claude Code

```bash
claude mcp add my-server -- node /abs/path/to/my-mcp-server/dist/server.js
```

## Wire into Cursor

`~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "my-server": {
      "command": "node",
      "args": ["/abs/path/to/my-mcp-server/dist/server.js"]
    }
  }
}
```

## Add a new tool

Edit `src/server.ts`:

1. Declare a Zod schema for its input.
2. Add it to the `ListToolsRequestSchema` handler's tools array (with a plain JSON inputSchema — the MCP wire format).
3. Add a branch to the `CallToolRequestSchema` handler that parses with your Zod schema and returns `{ content: [{ type: "text", text: "..." }] }`.

## Inspector UI

From the project root:

```bash
pnpm run inspector
```

Opens a local web UI where you can call each tool by hand, inspect the JSON-RPC wire traffic, and copy ready-to-paste install snippets for Claude Code, Cursor, Cline, Aider, and Windsurf.
