# my-mcp-server (http)

Streamable-HTTP MCP server scaffolded by [`create-mcp-server`](https://github.com/swarmclawai/create-mcp-server).

## Run

```bash
pnpm install
pnpm run dev        # hot-reload HTTP server on :3000
# or
pnpm run build
pnpm run start
```

## Wire into Claude Code

```bash
claude mcp add --transport http my-server http://localhost:3000/mcp
```

## Wire into Cursor

```json
{
  "mcpServers": {
    "my-server": {
      "url": "http://localhost:3000/mcp"
    }
  }
}
```
