import { sql } from "drizzle-orm";
import { check, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const pairingCodes = sqliteTable("pairing_codes", {
  id: integer("id").primaryKey(),
  codeHash: text("code_hash").notNull(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  usedAt: text("used_at"),
});

export const devices = sqliteTable(
  "devices",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    pairedAt: text("paired_at").notNull(),
  },
  // SQLite lets a text primary key be NULL, and drizzle-kit 1.0.0-rc.6 writes no NOT NULL for a
  // primary-key column even with .notNull(), so a check constraint guards it.
  (table) => [check("devices_id_not_null", sql`${table.id} IS NOT NULL`)],
);

export const profiles = sqliteTable(
  "profiles",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    avatar: text("avatar").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [check("profiles_id_not_null", sql`${table.id} IS NOT NULL`)],
);

export const watchGroups = sqliteTable(
  "watch_groups",
  {
    id: text("id").primaryKey(),
    key: text("key").unique(),
    name: text("name").notNull(),
    avatar: text("avatar").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [check("watch_groups_id_not_null", sql`${table.id} IS NOT NULL`)],
);

export const watchGroupMembers = sqliteTable(
  "watch_group_members",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => watchGroups.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    addedAt: text("added_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.profileId] })],
);
