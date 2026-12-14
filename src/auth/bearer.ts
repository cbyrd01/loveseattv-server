import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import type { Env, MiddlewareHandler } from "hono";
import { problem } from "../problem.ts";
import { type Device, findDeviceByToken } from "./devices.ts";

/** The Hono environment of every route behind the bearer middleware. */
export type AuthEnv = { Variables: { device: Device } } & Env;

// The scheme is case-insensitive (RFC 9110) and one or more spaces may follow it (RFC 6750);
// the token is base64url with the `lstv_` prefix.
const BEARER = /^bearer +([A-Za-z0-9_-]+)$/i;

/** Sets `c.var.device` from a valid bearer token, or answers 401 `unauthorized`. */
export function bearerAuth(orm: NodeSQLiteDatabase): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    const token = BEARER.exec(c.req.header("Authorization") ?? "")?.[1];
    const device = token === undefined ? undefined : findDeviceByToken(orm, token);
    if (device === undefined) {
      // Built here, not thrown: `onError` would drop the `WWW-Authenticate` header.
      return problem(401, "Unauthorized", {
        type: "unauthorized",
        headers: { "WWW-Authenticate": "Bearer" },
      });
    }
    c.set("device", device);
    await next();
    return undefined;
  };
}
