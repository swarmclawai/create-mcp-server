#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const server = new Server(
  { name: "my-mcp-server", version: "0.1.0" },
  { capabilities: { tools: {} } }
);

// ---- tool: echo ----------------------------------------------------------

const echoSchema = z.object({
  message: z.string().describe("text to echo back"),
});

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "echo",
      description: "Echo the provided text back to the caller.",
      inputSchema: {
        type: "object",
        properties: {
          message: { type: "string", description: "text to echo back" },
        },
        required: ["message"],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  if (req.params.name === "echo") {
    const { message } = echoSchema.parse(req.params.arguments);
    return {
      content: [{ type: "text", text: `echo: ${message}` }],
    };
  }
  throw new Error(`unknown tool: ${req.params.name}`);
});

// ---- boot ----------------------------------------------------------------

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  // Log to stderr only — stdout is reserved for MCP protocol traffic.
  process.stderr.write(`fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
