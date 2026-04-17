import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const mcp = new Server(
  { name: "my-mcp-server", version: "0.1.0" },
  { capabilities: { tools: {} } }
);

const echoSchema = z.object({ message: z.string() });

mcp.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "echo",
      description: "Echo the provided text back to the caller.",
      inputSchema: {
        type: "object",
        properties: { message: { type: "string" } },
        required: ["message"],
      },
    },
  ],
}));

mcp.setRequestHandler(CallToolRequestSchema, async (req) => {
  if (req.params.name === "echo") {
    const { message } = echoSchema.parse(req.params.arguments);
    return { content: [{ type: "text", text: `echo: ${message}` }] };
  }
  throw new Error(`unknown tool: ${req.params.name}`);
});

const app = new Hono();
app.get("/", (c) => c.text("mcp server — POST /mcp for MCP traffic\n"));

// Streamable HTTP transport handles POST /mcp. See the MCP spec for the
// exact request/response semantics; the SDK does the heavy lifting.
const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
await mcp.connect(transport);

app.all("/mcp", async (c) => {
  const res = new Response(
    new ReadableStream({
      start(controller) {
        transport.handleRequest(c.req.raw as unknown as Parameters<typeof transport.handleRequest>[0], {
          write(chunk: string) {
            controller.enqueue(new TextEncoder().encode(chunk));
          },
          end() {
            controller.close();
          },
        } as unknown as Parameters<typeof transport.handleRequest>[1]);
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } }
  );
  return res;
});

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, (info) => {
  process.stderr.write(`http-mcp listening on :${info.port}\n`);
});
