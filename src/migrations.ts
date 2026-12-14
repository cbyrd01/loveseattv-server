import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-sqlite/migrator";
import type { Database } from "./db.ts";

const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

/** Applies the SQL migrations in `drizzle/` that the database has not run yet. */
export function applyMigrations(database: Database): void {
  const failure = migrate(database.orm, { migrationsFolder });
  if (failure) {
    throw new Error(`migration failed: ${failure.exitCode}`);
  }
}
