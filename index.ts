import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { Request, Response } from "express";
import { ApliiqClient } from "./client";
import { registerProductTools } from "./tools/products";
import { registerDesignTools } from "./tools/designs";
import { registerOrderTools } from "./tools/orders";
import { registerArtworkTools } from "./tools/artwork";

// ─── Validate credentials ──────────────────────────────────────────────────

const APP_ID = process.env.APLIIQ_APP_ID;
const SHARED_SECRET = process.env.APLIIQ_SHARED_SECRET;
const PORT = parseInt(process.env.PORT ?? "3000", 10);

if (!APP_ID || !SHARED_SECRET) {
  console.error("❌ Missing APLIIQ_APP_ID or APLIIQ_SHARED_SECRET");
  console.error("   Set them in Railway environment variables.");
  process.exit(1);
}

// ─── Initialize MCP server ─────────────────────────────────────────────────

const server = new McpServer({
  name: "apliiq-mcp-server",
  version: "1.0.0",
});

// ─── Initialize Apliiq client ──────────────────────────────────────────────

const apliiqClient = new ApliiqClient(APP_ID, SHARED_SECRET);

// ─── Register all tools ────────────────────────────────────────────────────

registerProductTools(server, apliiqClient);
registerDesignTools(server, apliiqClient);
registerOrderTools(server, apliiqClient);
registerArtworkTools(server, apliiqClient);

// ─── Express + StreamableHTTP transport (stateless, modern) ───────────────

const app = express();
app.use(express.json());

// POST /mcp — handle all MCP requests (stateless, one transport per request)
app.post("/mcp", async (req: Request, res: Response) => {
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless mode
    enableJsonResponse: true,
  });

  res.on("close", () => {
    transport.close().catch(() => undefined);
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

// GET /health — Railway health check
app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    server: "apliiq-mcp-server",
    version: "1.0.0",
    timestamp: new Date().toISOString(),
  });
});

app.listen(PORT, () => {
  console.log(`✅ Apliiq MCP Server running on port ${PORT}`);
  console.log(`📡 MCP endpoint: http://localhost:${PORT}/mcp`);
  console.log(`💚 Health check: http://localhost:${PORT}/health`);
  console.log(`🔑 APP_ID loaded: ${APP_ID.substring(0, 8)}...`);
});
