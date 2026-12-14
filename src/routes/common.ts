import { z } from "@hono/zod-openapi";
import { DeviceNameSchema, MAX_DEVICE_NAME } from "../auth/device-name.ts";
import type { Logger } from "../logger.ts";
import { problemContent } from "../problem.ts";

export const security = [{ bearerAuth: [] }];

export const unauthorized = {
  description: "Problem: unauthorized. The token is missing, malformed, unknown or revoked.",
  headers: { "WWW-Authenticate": { schema: { type: "string" as const, enum: ["Bearer"] } } },
  content: problemContent,
};

export const tooLarge = {
  description: "Problem: the body is over 16 KiB.",
  content: problemContent,
};

/** A UUID from a client, lowercased: the server stores lowercase ids, Swift's UUID writes capitals. */
export const IdSchema = z.uuid().transform((id) => id.toLowerCase());

export const IdParamSchema = z.object({
  id: IdSchema.openapi({ param: { name: "id", in: "path" } }),
});

export const nameSchema = DeviceNameSchema.openapi({
  minLength: 1,
  maxLength: MAX_DEVICE_NAME,
  description:
    "Trimmed and NFC-normalised by the server. The real limit is 1 to 64 code points with no control or invisible characters; the bounds here are a coarse guide.",
});

/** A refine for an update body that must carry at least one of `fields`. */
export function atLeastOneField(fields: readonly string[]) {
  const check = (body: Record<string, unknown>) =>
    fields.some((field) => body[field] !== undefined);
  const message = `must contain ${fields.slice(0, -1).join(", ")}${fields.length > 1 ? " or " : ""}${fields.at(-1)}`;
  return [check, { message, path: [] as string[] }] as const;
}

/** Logs a warning naming the row (under `key`) whose stored avatar could not be read. */
export function warnUnreadableAvatar(logger: Logger, key: string) {
  return (id: string) => logger.warn({ [key]: id }, "unreadable avatar");
}
