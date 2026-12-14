import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sql } from "drizzle-orm";
import { drizzle, type NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";

export type Database = {
  orm: NodeSQLiteDatabase;
  ping(): boolean;
  close(): void;
};

export class DatabaseOpenError extends Error {
  readonly path: string;
  override readonly cause: unknown;

  constructor(dbPath: string, cause: unknown) {
    super(`Cannot open the database at ${dbPath}`);
    this.name = "DatabaseOpenError";
    this.path = dbPath;
    this.cause = cause;
  }
}

const IN_MEMORY = ":memory:";

// BEGIN IMMEDIATE alone succeeds on a read-only file; rewriting the header value is what fails.
// The rollback leaves the database unchanged.
function probeWritable(client: DatabaseSync): void {
  const row = client.prepare("PRAGMA user_version").get();
  const version = Number(row?.["user_version"] ?? 0);
  client.exec("BEGIN IMMEDIATE");
  client.exec(`PRAGMA user_version = ${version}`);
  client.exec("ROLLBACK");
}

function openClient(dbPath: string): DatabaseSync {
  const onDisk = dbPath !== IN_MEMORY;
  if (onDisk) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const client = new DatabaseSync(dbPath);
  try {
    if (onDisk) {
      client.exec("PRAGMA journal_mode = WAL");
    }
    client.exec("PRAGMA foreign_keys = ON");
    client.exec("PRAGMA busy_timeout = 5000");
    probeWritable(client);
  } catch (error) {
    client.close();
    throw error;
  }
  return client;
}

export function openDatabase(dbPath: string): Database {
  let client: DatabaseSync;
  try {
    client = openClient(dbPath);
  } catch (error) {
    throw new DatabaseOpenError(dbPath, error);
  }
  const orm = drizzle({ client });
  return {
    orm,
    ping() {
      try {
        orm.run(sql`select 1`);
        return true;
      } catch {
        return false;
      }
    },
    close() {
      if (client.isOpen) {
        client.close();
      }
    },
  };
}
