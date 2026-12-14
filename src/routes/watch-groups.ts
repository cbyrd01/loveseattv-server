import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import type { AuthEnv } from "../auth/bearer.ts";
import { DeviceNameSchema } from "../auth/device-name.ts";
import type { Logger } from "../logger.ts";
import { problemContent, routeProblem } from "../problem.ts";
import { AvatarSchema } from "../profiles/avatar.ts";
import { MAX_PROFILES } from "../profiles/profiles.ts";
import { listWatchGroups, updateWatchGroup } from "../profiles/watch-groups.ts";
import { IdParamSchema, security, tooLarge, unauthorized } from "./common.ts";

const WatchGroupSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    avatar: AvatarSchema,
    memberIds: z.array(z.uuid()).openapi({ description: "In the profiles' list order." }),
  })
  .openapi("WatchGroup");
const WatchGroupListSchema = z
  .object({ watchGroups: z.array(WatchGroupSchema) })
  .openapi("WatchGroupList");

const memberIdsSchema = z
  .array(z.uuid())
  .max(MAX_PROFILES)
  .refine((ids) => new Set(ids).size === ids.length, { message: "must not repeat a profile" })
  .openapi({ description: "Replaces the membership. An empty list empties the group." });

const UpdateSchema = z
  .object({
    name: DeviceNameSchema.optional().openapi({ minLength: 1, maxLength: 64 }),
    avatar: AvatarSchema.optional(),
    memberIds: memberIdsSchema.optional(),
  })
  .refine(
    (body) => body.name !== undefined || body.avatar !== undefined || body.memberIds !== undefined,
    { message: "must contain name, avatar or memberIds", path: [] },
  )
  .openapi("UpdateWatchGroupRequest");

const listRoute = createRoute({
  method: "get",
  path: "/api/v1/watch-groups",
  summary: "List the watch groups",
  security,
  responses: {
    200: {
      description: "The watch groups, oldest first.",
      content: { "application/json": { schema: WatchGroupListSchema } },
    },
    401: unauthorized,
  },
});

const updateRoute = createRoute({
  method: "patch",
  path: "/api/v1/watch-groups/{id}",
  summary: "Rename a watch group, change its avatar or replace its members",
  security,
  request: {
    params: IdParamSchema,
    body: { content: { "application/json": { schema: UpdateSchema } }, required: true },
  },
  responses: {
    200: {
      description: "The updated watch group.",
      content: { "application/json": { schema: WatchGroupSchema } },
    },
    400: {
      description: "Problem: validation-failed, including a member that is not a profile.",
      content: problemContent,
    },
    401: unauthorized,
    404: { description: "Problem: watch-group-not-found.", content: problemContent },
    413: tooLarge,
  },
});

export function registerWatchGroups(
  app: OpenAPIHono<AuthEnv>,
  deps: { orm: NodeSQLiteDatabase; now: () => Date; logger: Logger },
): void {
  const { orm, now, logger } = deps;
  const onUnreadable = (watchGroupId: string) => logger.warn({ watchGroupId }, "unreadable avatar");

  app.openapi(listRoute, (c) => c.json({ watchGroups: listWatchGroups(orm, onUnreadable) }, 200));

  app.openapi(updateRoute, (c) => {
    const { id } = c.req.valid("param");
    const result = updateWatchGroup(orm, now(), id, c.req.valid("json"), onUnreadable);
    if (result.ok) {
      logger.info({ watchGroupId: id }, "watch group updated");
      return c.json(result.group, 200);
    }
    if (result.reason === "unknown-member") {
      return routeProblem(400, "Bad Request", {
        type: "validation-failed",
        errors: [{ pointer: `/memberIds/${result.index}`, detail: "no such profile" }],
      });
    }
    return routeProblem(404, "Not Found", { type: result.reason });
  });
}
