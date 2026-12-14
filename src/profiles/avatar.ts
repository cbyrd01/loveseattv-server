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

export type OnUnreadable = (id: string) => void;

export function colorAvatar(color: Color): Avatar {
  return { kind: "color", color };
}

const FALLBACK_AVATAR: Avatar = colorAvatar("slate");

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

/** The stored avatar, or the fallback after telling `onUnreadable` which row it was. */
export function avatarOrFallback(stored: string, id: string, onUnreadable: OnUnreadable): Avatar {
  const avatar = readAvatar(stored);
  if (avatar === undefined) {
    onUnreadable(id);
    return FALLBACK_AVATAR;
  }
  return avatar;
}

/** The `name` and stored `avatar` of a row after a partial update. */
export function applyChanges(
  row: { name: string; avatar: string },
  changes: { name?: string | undefined; avatar?: Avatar | undefined },
): { name: string; avatar: string } {
  return {
    name: changes.name ?? row.name,
    avatar: changes.avatar === undefined ? row.avatar : storeAvatar(changes.avatar),
  };
}
