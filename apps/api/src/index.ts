import "dotenv/config";

import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";

import { logger } from "./logger.js";
import { runMigrations } from "./db/migrate.js";
import { escalationsRouter, decisionsRouter } from "./routes/index.js";
import { authMiddleware } from "./auth/middleware.js";
import { handleMcpRequest } from "./mcp/index.js";

const app = new Hono();

// CORS — must be registered before all routes so OPTIONS preflight never hits auth
app.use(
  "*",
  cors({
    origin: "*",
    allowHeaders: [
      "Authorization",
      "Content-Type",
      "mcp-session-id",
      "mcp-protocol-version",  // required by MCP Streamable HTTP after initialize
      "last-event-id",          // required for SSE resumption
    ],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    exposeHeaders: ["mcp-session-id"],
    maxAge: 86400,
  }),
);

// ---------------------------------------------------------------------------
// TODO: Mount routers as they are implemented
//
// Routes (planned):
//   POST /mcp                         — MCP server endpoint (Streamable HTTP transport)
//   POST /api/v1/proxy                — data_gateway_proxy tool handler
//   GET  /api/v1/escalations/:id      — check escalation status
//   POST /api/v1/escalations/:id/approve  — approve escalation (admin)
//   POST /api/v1/escalations/:id/reject   — reject escalation (admin)
//   GET  /api/v1/decisions            — audit log list (admin)
//   GET  /api/v1/decisions/:id        — audit log detail (admin)
//   GET  /api/v1/audit-alerts         — anomaly alerts (admin)
//   POST /api/v1/auth/verify          — verify API key (internal)
//   GET  /health                      — health check
// ---------------------------------------------------------------------------


app.route("/escalations", escalationsRouter);
app.route("/decisions", decisionsRouter);
app.get("/stats", (c) => decisionsRouter.fetch(new Request(new URL("/stats", c.req.url), c.req.raw), c.env));

// MCP endpoint - requires auth
app.all("/mcp", authMiddleware, async (c) => {
  const user = c.get("user");
  const response = await handleMcpRequest(c.req.raw, user);
  return response;
});

app.get("/health", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

// 404 handler
app.notFound((c) => {
  return c.json(
    {
      type: "https://httpstatuses.com/404",
      title: "Not Found",
      status: 404,
      detail: `Route ${c.req.method} ${c.req.path} not found`,
    },
    404,
  );
});

// Error handler
app.onError((err, c) => {
  logger.error("Unhandled error", {
    error: err.message,
    stack: err.stack,
    path: c.req.path,
    method: c.req.method,
  });

  return c.json(
    {
      type: "https://httpstatuses.com/500",
      title: "Internal Server Error",
      status: 500,
      detail: "An unexpected error occurred",
    },
    500,
  );
});

const port = parseInt(process.env["PORT"] ?? "3000", 10);

logger.info("Running database migrations...");
await runMigrations();
logger.info("Migrations complete");

logger.info("Starting Data Gateway API server", { port });

serve(
  {
    fetch: app.fetch,
    port,
  },
  (info) => {
    logger.info("Data Gateway API server listening", { port: info.port });
  },
);
