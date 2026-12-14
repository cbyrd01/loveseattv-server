import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { profiles } from "../schema.ts";
import {
  type Avatar,
  applyChanges,
  avatarOrFallback,
  type Color,
  colorAvatar,
  type OnUnreadable,
  PALETTE,
  readAvatar,
  storeAvatar,
} from "./avatar.ts";
import { joinBuiltInGroups } from "./watch-groups.ts";

export const MAX_PROFILES = 12;

export type Profile = { id: string; name: string; avatar: Avatar; createdAt: string };

type Row = typeof profiles.$inferSelect;

function toProfile(row: Row, onUnreadable: OnUnreadable): Profile {
  const avatar = avatarOrFallback(row.avatar, row.id, onUnreadable);
  return { id: row.id, name: row.name, avatar, createdAt: row.createdAt };
}

/** The least-used token among the palette without `velvet`; ties go to the earlier token. */
export function nextColor(used: readonly Color[]): Color {
  const candidates = PALETTE.filter((color) => color !== "velvet");
  const uses = (color: Color) => used.filter((u) => u === color).length;
  return candidates.reduce((best, color) => (uses(color) < uses(best) ? color : best));
}

export function listProfiles(
  orm: NodeSQLiteDatabase,
  onUnreadable: OnUnreadable = () => undefined,
): Profile[] {
  return orm
    .select()
    .from(profiles)
    .orderBy(asc(profiles.createdAt), asc(profiles.id))
    .all()
    .map((row) => toProfile(row, onUnreadable));
}

/** `name` is already validated. Count, colour and Together membership are decided in one transaction. */
export function createProfile(
  orm: NodeSQLiteDatabase,
  now: Date,
  name: string,
): { ok: true; profile: Profile } | { ok: false; reason: "too-many-profiles" } {
  return orm.transaction(
    (tx) => {
      const existing = tx.select({ avatar: profiles.avatar }).from(profiles).all();
      if (existing.length >= MAX_PROFILES) {
        return { ok: false, reason: "too-many-profiles" } as const;
      }
      const used = existing.flatMap((row) => {
        const avatar = readAvatar(row.avatar);
        return avatar === undefined ? [] : [avatar.color];
      });
      const avatar = colorAvatar(nextColor(used));
      const createdAt = now.toISOString();
      const id = randomUUID();
      tx.insert(profiles)
        .values({ id, name, avatar: storeAvatar(avatar), createdAt })
        .run();
      joinBuiltInGroups(tx, id, existing.length, now);
      return { ok: true, profile: { id, name, avatar, createdAt } } as const;
    },
    { behavior: "immediate" },
  );
}

export function updateProfile(
  orm: NodeSQLiteDatabase,
  id: string,
  changes: { name?: string | undefined; avatar?: Avatar | undefined },
  onUnreadable: OnUnreadable = () => undefined,
): { ok: true; profile: Profile } | { ok: false; reason: "profile-not-found" } {
  return orm.transaction(
    (tx) => {
      const row = tx.select().from(profiles).where(eq(profiles.id, id)).get();
      if (row === undefined) {
        return { ok: false, reason: "profile-not-found" } as const;
      }
      const next: Row = { ...row, ...applyChanges(row, changes) };
      tx.update(profiles)
        .set({ name: next.name, avatar: next.avatar })
        .where(eq(profiles.id, id))
        .run();
      return { ok: true, profile: toProfile(next, onUnreadable) } as const;
    },
    { behavior: "immediate" },
  );
}

/** Group memberships go with the profile (`ON DELETE CASCADE`). */
export function deleteProfile(orm: NodeSQLiteDatabase, id: string): boolean {
  return orm.delete(profiles).where(eq(profiles.id, id)).run().changes > 0;
}
