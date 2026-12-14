import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { AuthEnv } from "../auth/bearer.ts";

const SERVER_NAME = "loveseattv-server";

const HealthSchema = z
  .object({
    status: z.enum(["ok", "unavailable"]),
    name: z.literal(SERVER_NAME),
    version: z.string(),
  })
  .openapi("Health");

const body = { content: { "application/json": { schema: HealthSchema } } };

const healthRoute = createRoute({
  method: "get",
  path: "/health",
  summary: "Server health",
  responses: {
    200: { ...body, description: "The server and its database are up." },
    503: { ...body, description: "The database does not respond." },
  },
});

export function registerHealth(
  app: OpenAPIHono<AuthEnv>,
  deps: { ping: () => boolean; version: string },
): void {
  app.openapi(healthRoute, (c) => {
    const up = deps.ping();
    return c.json(
      {
        status: up ? ("ok" as const) : ("unavailable" as const),
        name: SERVER_NAME,
        version: deps.version,
      },
      up ? 200 : 503,
    );
  });
}
