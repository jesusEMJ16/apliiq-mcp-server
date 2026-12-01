import { createHash, timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { ErrorRequestHandler } from "express";
import { ApliiqClient } from "./client";
import { registerProductTools } from "./tools/products";
import { registerDesignTools } from "./tools/designs";
import { registerOrderTools } from "./tools/orders";
import { registerArtworkTools } from "./tools/artwork";

// Each HTTP request gets its own server and transport. Only the stateless provider
// client and the digest of the caller token are shared between requests.
export function createConnectorApp(env: NodeJS.ProcessEnv) {
  const { APLIIQ_APP_ID: appId, APLIIQ_SHARED_SECRET: secret, MCP_ACCESS_TOKEN: accessToken } = env;
  if (!appId?.trim() || !secret?.trim()) {
    throw new Error("Set APLIIQ_APP_ID and APLIIQ_SHARED_SECRET.");
  }
  if (!accessToken || !/^[A-Za-z0-9._~+/=-]{32,512}$/.test(accessToken) ||
      accessToken === appId || accessToken === secret) {
    throw new Error("Set an independent, randomly generated MCP_ACCESS_TOKEN (32–512 characters).");
  }

  const expectedDigest = createHash("sha256").update(accessToken).digest();
  const provider = new ApliiqClient(appId, secret);
  const allowOrderCreation = env.APLIIQ_ENABLE_ORDER_CREATION === "true";
  const app = express();
  app.disable("x-powered-by");
  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.all("/mcp", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    // This private endpoint is for server-to-server clients. Browsers that send an
    // Origin cannot initiate requests, even when the connector runs on localhost.
    if (req.headers.origin !== undefined) {
      res.status(403).end();
      return;
    }
    const auth = /^Bearer +([A-Za-z0-9._~+/=-]{32,512})$/i.exec(req.headers.authorization ?? "");
    if (!auth || !timingSafeEqual(expectedDigest, createHash("sha256").update(auth[1]).digest())) {
      res.set("WWW-Authenticate", 'Bearer realm="apliiq-mcp"').status(401).end();
      return;
    }
    next();
  });

  app.post("/mcp", express.json(), async (req, res, next) => {
    const server = new McpServer({ name: "apliiq-mcp-server", version: "1.0.0" });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.once("close", () => { void server.close().catch(() => undefined); });
    try {
      registerProductTools(server, provider);
      registerDesignTools(server, provider);
      registerOrderTools(server, provider, allowOrderCreation);
      registerArtworkTools(server, provider);
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      next(error);
    }
  });
  app.all("/mcp", (_req, res) => { res.set("Allow", "POST").status(405).end(); });

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (res.headersSent) { res.end(); return; }
    const status = error.type === "entity.too.large" ? 413 : error.type === "entity.parse.failed" ? 400 : 500;
    res.status(status).json({ error: status === 500 ? "Internal error" : "Invalid request body" });
  };
  app.use(handleError);
  return app;
}

if (require.main === module) {
  try {
    const app = createConnectorApp(process.env);
    const port = Number(process.env.PORT ?? "3000");
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be 1–65535.");
    const host = process.env.HOST ?? (process.env.RAILWAY_ENVIRONMENT_ID ? "0.0.0.0" : "127.0.0.1");
    app.listen(port, host, () => { console.log(`Apliiq connector listening on port ${port}.`); });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Unable to start the Apliiq connector.");
    process.exitCode = 1;
  }
}
