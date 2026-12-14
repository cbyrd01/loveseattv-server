import { z } from "@hono/zod-openapi";

export const PALETTE = [
  "velvet",
  "coral",
  "marigold",
  "olive",
  "sage",
  "teal",
  "sky",
  "indigo",
  "plum",
  "slate",
] as const;

export type Color = (typeof PALETTE)[number];

export const AvatarSchema = z
  .discriminatedUnion("kind", [z.object({ kind: z.literal("color"), color: z.enum(PALETTE) })])
  .openapi("Avatar");

export type Avatar = z.infer<typeof AvatarSchema>;

export const FALLBACK_AVATAR: Avatar = { kind: "color", color: "slate" };

/** Parses a stored avatar; undefined when the JSON or its shape is bad. */
export function readAvatar(stored: string): Avatar | undefined {
  let json: unknown;
  try {
    json = JSON.parse(stored);
  } catch {
    return undefined;
  }
  const parsed = AvatarSchema.safeParse(json);
  return parsed.success ? parsed.data : undefined;
}

export function storeAvatar(avatar: Avatar): string {
  return JSON.stringify(avatar);
}
