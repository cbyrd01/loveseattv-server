import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-sqlite/migrator";
import type { Database } from "./db.ts";
import { ensureBuiltInGroups } from "./profiles/seed.ts";

const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

/** Applies the SQL migrations in `drizzle/` that the database has not run yet, then seeds the built-in watch groups. */
export function applyMigrations(database: Database, now: Date = new Date()): void {
  const failure = migrate(database.orm, { migrationsFolder });
  if (failure) {
    throw new Error(`migration failed: ${failure.exitCode}`);
  }
  ensureBuiltInGroups(database.orm, now);
}
