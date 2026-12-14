import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import type { AuthEnv } from "../auth/bearer.ts";
import { DeviceNameSchema } from "../auth/device-name.ts";
import { redeemCode } from "../auth/pairing.ts";
import type { Logger } from "../logger.ts";
import { problemContent, routeProblem } from "../problem.ts";

const RequestSchema = z
  .object({
    code: z.string().regex(/^[0-9]{6}$/, "must be six digits"),
    deviceName: DeviceNameSchema.openapi({
      minLength: 1,
      maxLength: 64,
      description:
        "Trimmed and NFC-normalised by the server. The real limit is 1 to 64 code points with no control or invisible characters; the bounds here are a coarse guide.",
    }),
  })
  .openapi("PairingRequest");

const ResultSchema = z.object({ token: z.string(), deviceId: z.uuid() }).openapi("PairingResult");

const pairingRoute = createRoute({
  method: "post",
  path: "/api/v1/pairing",
  summary: "Pair a device with the code the host printed",
  security: [],
  request: { body: { content: { "application/json": { schema: RequestSchema } }, required: true } },
  responses: {
    201: {
      description: "Paired. The token is shown once.",
      content: { "application/json": { schema: ResultSchema } },
    },
    400: {
      description: "Problem: validation-failed, invalid-code or expired-code.",
      content: problemContent,
    },
    413: { description: "Problem: the body is over 16 KiB.", content: problemContent },
    429: {
      description: "Problem: too-many-attempts. The code is closed.",
      content: problemContent,
    },
  },
});

const TITLES = {
  "invalid-code": "Bad Request",
  "expired-code": "Bad Request",
  "too-many-attempts": "Too Many Requests",
} as const;

export function registerPairing(
  app: OpenAPIHono<AuthEnv>,
  deps: { orm: NodeSQLiteDatabase; now: () => Date; logger: Logger },
): void {
  const { orm, now, logger } = deps;
  app.openapi(pairingRoute, (c) => {
    const { code, deviceName } = c.req.valid("json");
    const result = redeemCode(orm, now(), code, deviceName);
    if (result.ok) {
      logger.info({ deviceId: result.deviceId }, "device paired");
      // RFC 6749 §5.1: a response carrying a token must not be cached, by a proxy or anything else.
      return c.json({ token: result.token, deviceId: result.deviceId }, 201, {
        "Cache-Control": "no-store",
        Pragma: "no-cache",
      });
    }
    if (result.reason === "too-many-attempts") {
      logger.warn({ failedAttempts: result.failedAttempts }, "pairing code closed");
      return routeProblem(429, TITLES[result.reason], { type: result.reason });
    }
    if (result.reason === "invalid-code" && result.failedAttempts !== undefined) {
      logger.warn({ failedAttempts: result.failedAttempts }, "wrong pairing code");
    }
    return routeProblem(400, TITLES[result.reason], { type: result.reason });
  });
}
