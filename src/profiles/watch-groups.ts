import { asc, eq } from "drizzle-orm";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { profiles, watchGroupMembers, watchGroups } from "../schema.ts";
import { type Avatar, FALLBACK_AVATAR, readAvatar, storeAvatar } from "./avatar.ts";
import type { OnUnreadable } from "./profiles.ts";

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
  let avatar = readAvatar(row.avatar);
  if (avatar === undefined) {
    onUnreadable(row.id);
    avatar = FALLBACK_AVATAR;
  }
  return { id: row.id, name: row.name, avatar, memberIds: memberIdsOf(orm, row.id) };
}

export function listWatchGroups(orm: NodeSQLiteDatabase, onUnreadable: OnUnreadable): WatchGroup[] {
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
  onUnreadable: OnUnreadable,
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
        // The route rejects duplicates; the Set is a backstop for other callers.
        for (const profileId of new Set(memberIds)) {
          tx.insert(watchGroupMembers).values({ groupId: id, profileId, addedAt }).run();
        }
      }
      const next: Row = {
        ...row,
        name: changes.name ?? row.name,
        avatar: changes.avatar === undefined ? row.avatar : storeAvatar(changes.avatar),
      };
      tx.update(watchGroups)
        .set({ name: next.name, avatar: next.avatar })
        .where(eq(watchGroups.id, id))
        .run();
      return { ok: true, group: toWatchGroup(tx, next, onUnreadable) } as const;
    },
    { behavior: "immediate" },
  );
}
