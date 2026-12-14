import fs from "node:fs";
import pkg from "../package.json" with { type: "json" };
import { createApp } from "./app.ts";
import { type Database, DatabaseOpenError, openDatabase } from "./db.ts";
import { createLogger } from "./logger.ts";
import { applyMigrations } from "./migrations.ts";
import { startServer } from "./server.ts";
import { OPTIONS_PATH } from "./startup/app-options.ts";
import { realOps } from "./startup/data-dir.ts";
import { prepareStartup } from "./startup/prepare.ts";

const parsed = prepareStartup(process.env, {
  readOptions: () => fs.readFileSync(OPTIONS_PATH, "utf8"),
  ops: realOps,
});
if (!parsed.ok) {
  const logger = createLogger("fatal");
  for (const problem of parsed.problems) {
    logger.fatal(problem);
  }
  process.exit(1);
}

const { config } = parsed;
const logger = createLogger(config.logLevel);

let database: Database;
try {
  database = openDatabase(config.databasePath);
} catch (error) {
  if (error instanceof DatabaseOpenError) {
    const reason = error.cause instanceof Error ? error.cause.message : String(error.cause);
    logger.fatal({ path: error.path, reason }, "cannot open the database");
  } else {
    logger.fatal({ err: error }, "startup failed");
  }
  process.exit(1);
}

try {
  applyMigrations(database);
} catch (error) {
  logger.fatal({ err: error }, "cannot migrate the database");
  database.close();
  process.exit(1);
}

try {
  const app = createApp({
    logger,
    ping: () => database.ping(),
    version: pkg.version,
    orm: database.orm,
  });
  const server = await startServer({ app, config, database });
  logger.info({ host: config.host, port: server.port }, "listening");

  const shutdown = (signal: string) => {
    logger.info({ signal }, "shutting down");
    server.close().then(
      () => process.exit(0),
      (error: unknown) => {
        logger.error({ err: error }, "shutdown failed");
        process.exit(1);
      },
    );
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
} catch (error) {
  logger.fatal({ err: error }, "startup failed");
  database.close();
  process.exit(1);
}
