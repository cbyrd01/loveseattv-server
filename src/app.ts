import { OpenAPIHono } from "@hono/zod-openapi";
import type { Logger } from "./logger.ts";
import { problem } from "./problem.ts";
import { registerHealth } from "./routes/health.ts";

export type AppDeps = { logger: Logger; ping: () => boolean; version: string };

export function createApp(deps: AppDeps): OpenAPIHono {
  const { logger } = deps;
  const app = new OpenAPIHono();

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

  registerHealth(app, deps);

  app.doc31("/openapi.json", {
    openapi: "3.1.0",
    info: { title: "LoveseatTV server API", version: deps.version },
  });

  app.notFound(() => problem(404, "Not Found"));
  app.onError((error) => {
    logger.error({ err: error }, "unhandled error");
    return problem(500, "Internal Server Error");
  });

  return app;
}
