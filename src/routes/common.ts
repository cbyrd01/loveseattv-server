import { z } from "@hono/zod-openapi";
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
