import { randomUUID } from "node:crypto";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { watchGroups } from "../schema.ts";
import { colorAvatar, storeAvatar } from "./avatar.ts";

export const TOGETHER_KEY = "together";

/** Inserts the built-in watch groups that are missing; existing rows stay as they are. */
export function ensureBuiltInGroups(orm: NodeSQLiteDatabase, now: Date): void {
  orm
    .insert(watchGroups)
    .values({
      id: randomUUID(),
      key: TOGETHER_KEY,
      name: "Together",
      avatar: storeAvatar(colorAvatar("velvet")),
      createdAt: now.toISOString(),
    })
    .onConflictDoNothing({ target: watchGroups.key })
    .run();
}
