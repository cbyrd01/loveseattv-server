import { asc, eq } from "drizzle-orm";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { profiles, watchGroupMembers, watchGroups } from "../schema.ts";
import { type Avatar, applyChanges, avatarOrFallback, type OnUnreadable } from "./avatar.ts";
import { TOGETHER_KEY } from "./seed.ts";

/** A new profile joins Together when fewer than this many profiles exist. */
const TOGETHER_AUTO_JOIN = 2;

export type WatchGroup = { id: string; name: string; avatar: Avatar; memberIds: string[] };

type Orm = Pick<NodeSQLiteDatabase, "select">;
type Row = typeof watchGroups.$inferSelect;

/** Member ids in the profiles' list order: `created_at`, then `id`. */
function memberIdsOf(orm: Orm, groupId: string): string[] {
  return orm
    .select({ id: profiles.id })
    .from(watchGroupMembers)
    .innerJoin(profiles, eq(profiles.id, watchGroupMembers.profileId))
    .where(eq(watchGroupMembers.groupId, groupId))
    .orderBy(asc(profiles.createdAt), asc(profiles.id))
    .all()
    .map((row) => row.id);
}

function toWatchGroup(orm: Orm, row: Row, onUnreadable: OnUnreadable): WatchGroup {
  const avatar = avatarOrFallback(row.avatar, row.id, onUnreadable);
  return { id: row.id, name: row.name, avatar, memberIds: memberIdsOf(orm, row.id) };
}

export function listWatchGroups(
  orm: NodeSQLiteDatabase,
  onUnreadable: OnUnreadable = () => undefined,
): WatchGroup[] {
  return orm
    .select()
    .from(watchGroups)
    .orderBy(asc(watchGroups.createdAt), asc(watchGroups.id))
    .all()
    .map((row) => toWatchGroup(orm, row, onUnreadable));
}

/** `memberIds` replaces the membership; the first unknown profile id aborts with its index. */
export function updateWatchGroup(
  orm: NodeSQLiteDatabase,
  now: Date,
  id: string,
  changes: {
    name?: string | undefined;
    avatar?: Avatar | undefined;
    memberIds?: string[] | undefined;
  },
  onUnreadable: OnUnreadable = () => undefined,
):
  | { ok: true; group: WatchGroup }
  | { ok: false; reason: "watch-group-not-found" }
  | { ok: false; reason: "unknown-member"; index: number } {
  return orm.transaction(
    (tx) => {
      const row = tx.select().from(watchGroups).where(eq(watchGroups.id, id)).get();
      if (row === undefined) {
        return { ok: false, reason: "watch-group-not-found" } as const;
      }
      const { memberIds } = changes;
      if (memberIds !== undefined) {
        const known = new Set(
          tx
            .select({ id: profiles.id })
            .from(profiles)
            .all()
            .map((p) => p.id),
        );
        const index = memberIds.findIndex((memberId) => !known.has(memberId));
        if (index >= 0) {
          return { ok: false, reason: "unknown-member", index } as const;
        }
        tx.delete(watchGroupMembers).where(eq(watchGroupMembers.groupId, id)).run();
        const addedAt = now.toISOString();
        for (const profileId of memberIds) {
          tx.insert(watchGroupMembers).values({ groupId: id, profileId, addedAt }).run();
        }
      }
      const next: Row = { ...row, ...applyChanges(row, changes) };
      tx.update(watchGroups)
        .set({ name: next.name, avatar: next.avatar })
        .where(eq(watchGroups.id, id))
        .run();
      return { ok: true, group: toWatchGroup(tx, next, onUnreadable) } as const;
    },
    { behavior: "immediate" },
  );
}

/** Adds the profile to Together when fewer than two profiles existed before it. */
export function joinBuiltInGroups(
  tx: Pick<NodeSQLiteDatabase, "select" | "insert">,
  profileId: string,
  profilesBefore: number,
  now: Date,
): void {
  const together = tx
    .select({ id: watchGroups.id })
    .from(watchGroups)
    .where(eq(watchGroups.key, TOGETHER_KEY))
    .get();
  if (together !== undefined && profilesBefore < TOGETHER_AUTO_JOIN) {
    tx.insert(watchGroupMembers)
      .values({ groupId: together.id, profileId, addedAt: now.toISOString() })
      .run();
  }
}
