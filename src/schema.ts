import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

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
  (table) => [check("devices_id_not_null", sql`${table.id} IS NOT NULL`)],
);
