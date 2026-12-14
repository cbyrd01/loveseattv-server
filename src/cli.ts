import fs from "node:fs";
import { runCommand } from "./cli/commands.ts";
import { type Database, DatabaseOpenError, openDatabase } from "./db.ts";
import { applyMigrations } from "./migrations.ts";
import { OPTIONS_PATH } from "./startup/app-options.ts";
import { realOps } from "./startup/data-dir.ts";
import { prepareStartup } from "./startup/prepare.ts";

const out = (line: string) => process.stdout.write(`${line}\n`);
const err = (line: string) => process.stderr.write(`${line}\n`);

const parsed = prepareStartup(process.env, {
  readOptions: () => fs.readFileSync(OPTIONS_PATH, "utf8"),
  ops: realOps,
});
if (!parsed.ok) {
  for (const problem of parsed.problems) {
    err(problem);
  }
  process.exit(1);
}

let database: Database;
try {
  database = openDatabase(parsed.config.databasePath);
} catch (error) {
  if (error instanceof DatabaseOpenError) {
    const reason = error.cause instanceof Error ? error.cause.message : String(error.cause);
    err(`cannot open the database at ${error.path}: ${reason}`);
  } else {
    err(`startup failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  process.exit(1);
}

let code: number;
try {
  applyMigrations(database);
  code = runCommand(process.argv.slice(2), { orm: database.orm, now: () => new Date(), out, err });
} catch (error) {
  err(`command failed: ${error instanceof Error ? error.message : String(error)}`);
  code = 1;
} finally {
  database.close();
}
// Not process.exit(): output still queued for a pipe would be cut off.
process.exitCode = code;
