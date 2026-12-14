import { z } from "@hono/zod-openapi";
import { DeviceNameSchema } from "../auth/device-name.ts";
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

export const IdParamSchema = z.object({
  id: z.uuid().openapi({ param: { name: "id", in: "path" } }),
});

export const nameSchema = DeviceNameSchema.openapi({
  minLength: 1,
  maxLength: 64,
  description:
    "Trimmed and NFC-normalised by the server. The real limit is 1 to 64 code points with no control or invisible characters; the bounds here are a coarse guide.",
});
