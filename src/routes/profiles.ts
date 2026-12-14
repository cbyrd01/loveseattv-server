import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import type { AuthEnv } from "../auth/bearer.ts";
import { DeviceNameSchema } from "../auth/device-name.ts";
import type { Logger } from "../logger.ts";
import { problemContent, routeProblem } from "../problem.ts";
import { AvatarSchema } from "../profiles/avatar.ts";
import { createProfile, listProfiles, updateProfile } from "../profiles/profiles.ts";
import { IdParamSchema, security, tooLarge, unauthorized } from "./common.ts";

const nameSchema = DeviceNameSchema.openapi({
  minLength: 1,
  maxLength: 64,
  description:
    "Trimmed and NFC-normalised by the server. The real limit is 1 to 64 code points with no control or invisible characters; the bounds here are a coarse guide.",
});

const ProfileSchema = z
  .object({ id: z.uuid(), name: z.string(), avatar: AvatarSchema, createdAt: z.iso.datetime() })
  .openapi("Profile");
const ProfileListSchema = z.object({ profiles: z.array(ProfileSchema) }).openapi("ProfileList");
const CreateSchema = z.object({ name: nameSchema }).openapi("CreateProfileRequest");
const UpdateSchema = z
  .object({ name: nameSchema.optional(), avatar: AvatarSchema.optional() })
  .refine((body) => body.name !== undefined || body.avatar !== undefined, {
    message: "must contain name or avatar",
    path: [],
  })
  .openapi("UpdateProfileRequest");

const listRoute = createRoute({
  method: "get",
  path: "/api/v1/profiles",
  summary: "List the profiles",
  security,
  responses: {
    200: {
      description: "The profiles, oldest first.",
      content: { "application/json": { schema: ProfileListSchema } },
    },
    401: unauthorized,
  },
});

const createRouteDef = createRoute({
  method: "post",
  path: "/api/v1/profiles",
  summary: "Create a profile",
  security,
  request: { body: { content: { "application/json": { schema: CreateSchema } }, required: true } },
  responses: {
    201: {
      description: "Created. The server picks the avatar colour.",
      content: { "application/json": { schema: ProfileSchema } },
    },
    400: { description: "Problem: validation-failed.", content: problemContent },
    401: unauthorized,
    409: { description: "Problem: too-many-profiles.", content: problemContent },
    413: tooLarge,
  },
});

const updateRoute = createRoute({
  method: "patch",
  path: "/api/v1/profiles/{id}",
  summary: "Rename a profile or change its avatar",
  security,
  request: {
    params: IdParamSchema,
    body: { content: { "application/json": { schema: UpdateSchema } }, required: true },
  },
  responses: {
    200: {
      description: "The updated profile.",
      content: { "application/json": { schema: ProfileSchema } },
    },
    400: { description: "Problem: validation-failed.", content: problemContent },
    401: unauthorized,
    404: { description: "Problem: profile-not-found.", content: problemContent },
    413: tooLarge,
  },
});

export function registerProfiles(
  app: OpenAPIHono<AuthEnv>,
  deps: { orm: NodeSQLiteDatabase; now: () => Date; logger: Logger },
): void {
  const { orm, now, logger } = deps;
  const onUnreadable = (profileId: string) => logger.warn({ profileId }, "unreadable avatar");

  app.openapi(listRoute, (c) => c.json({ profiles: listProfiles(orm, onUnreadable) }, 200));

  app.openapi(createRouteDef, (c) => {
    const result = createProfile(orm, now(), c.req.valid("json").name);
    if (!result.ok) {
      return routeProblem(409, "Conflict", {
        type: result.reason,
        detail: "At most 12 profiles.",
      });
    }
    logger.info({ profileId: result.profile.id }, "profile created");
    return c.json(result.profile, 201);
  });

  app.openapi(updateRoute, (c) => {
    const { id } = c.req.valid("param");
    const result = updateProfile(orm, id, c.req.valid("json"), onUnreadable);
    if (!result.ok) {
      return routeProblem(404, "Not Found", { type: result.reason });
    }
    logger.info({ profileId: id }, "profile updated");
    return c.json(result.profile, 200);
  });
}
