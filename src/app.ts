import { STATUS_CODES } from "node:http";
import { OpenAPIHono } from "@hono/zod-openapi";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { HTTPException } from "hono/http-exception";
import { type AuthEnv, bearerAuth } from "./auth/bearer.ts";
import type { Logger } from "./logger.ts";
import { problem } from "./problem.ts";
import { registerDevices } from "./routes/devices.ts";
import { registerHealth } from "./routes/health.ts";
import { registerPairing } from "./routes/pairing.ts";
import { validationHook } from "./validation.ts";

export type AppDeps = {
  logger: Logger;
  ping: () => boolean;
  version: string;
  orm: NodeSQLiteDatabase;
  now?: () => Date;
};

export function createApp(deps: AppDeps): OpenAPIHono<AuthEnv> {
  const { logger, orm } = deps;
  const now = deps.now ?? (() => new Date());
  const app = new OpenAPIHono<AuthEnv>({ defaultHook: validationHook });

  // One line per request: method, path without the query, status and duration. No headers or bodies.
  app.use(async (c, next) => {
    const started = performance.now();
    await next();
    logger.info(
      {
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        durationMs: Math.round(performance.now() - started),
      },
      "request",
    );
  });

  // Before the routes and the not-found handler, so an unknown or malformed request gets 401.
  const bearer = bearerAuth(orm);
  app.use("/api/v1/*", (c, next) =>
    c.req.method === "POST" && c.req.path === "/api/v1/pairing" ? next() : bearer(c, next),
  );
  app.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", {
    type: "http",
    scheme: "bearer",
  });

  registerHealth(app, deps);
  registerPairing(app, { orm, now, logger });
  registerDevices(app, { orm, logger });

  app.doc31("/openapi.json", {
    openapi: "3.1.0",
    info: { title: "LoveseatTV server API", version: deps.version },
  });

  app.notFound(() => problem(404, "Not Found"));
  app.onError((error) => {
    if (error instanceof HTTPException) {
      return problem(error.status, STATUS_CODES[error.status] ?? "Error");
    }
    logger.error({ err: error }, "unhandled error");
    return problem(500, "Internal Server Error");
  });

  return app;
}
