import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import type { AuthEnv } from "../auth/bearer.ts";
import { deleteDevice } from "../auth/devices.ts";
import type { Logger } from "../logger.ts";
import { problemContent } from "../problem.ts";

const CurrentDeviceSchema = z
  .object({ deviceId: z.uuid(), name: z.string(), pairedAt: z.iso.datetime() })
  .openapi("CurrentDevice");

const security = [{ bearerAuth: [] }];
const unauthorized = {
  description: "Problem: unauthorized. The token is missing, malformed, unknown or revoked.",
  headers: { "WWW-Authenticate": { schema: { type: "string" as const, enum: ["Bearer"] } } },
  content: problemContent,
};

const getRoute = createRoute({
  method: "get",
  path: "/api/v1/devices/current",
  summary: "The device that owns the token",
  security,
  responses: {
    200: {
      description: "The device.",
      content: { "application/json": { schema: CurrentDeviceSchema } },
    },
    401: unauthorized,
  },
});

const deleteRoute = createRoute({
  method: "delete",
  path: "/api/v1/devices/current",
  summary: "Unpair: delete the device and its token",
  security,
  responses: { 204: { description: "The device and its token are gone." }, 401: unauthorized },
});

export function registerDevices(
  app: OpenAPIHono<AuthEnv>,
  deps: { orm: NodeSQLiteDatabase; logger: Logger },
): void {
  const { orm, logger } = deps;
  app.openapi(getRoute, (c) => {
    const { id, name, pairedAt } = c.var.device;
    return c.json({ deviceId: id, name, pairedAt }, 200, { "Cache-Control": "no-store" });
  });
  app.openapi(deleteRoute, (c) => {
    const { id } = c.var.device;
    deleteDevice(orm, id);
    logger.info({ deviceId: id }, "device unpaired");
    return c.body(null, 204);
  });
}
