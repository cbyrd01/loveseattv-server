import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DatabaseOpenError, openDatabase } from "../src/db.ts";
import { thrownBy, useTempDir } from "./helpers.ts";

const tempDir = useTempDir("loveseattv-");

describe("openDatabase", () => {
  it("pings an in-memory database", () => {
    const database = openDatabase(":memory:");
    expect(database.ping()).toBe(true);
    database.close();
  });

  it("returns false from ping after close, without throwing", () => {
    const database = openDatabase(":memory:");
    database.close();
    expect(database.ping()).toBe(false);
  });

  it("creates the parent directory and file, in WAL mode", () => {
    const file = path.join(tempDir(), "nested", "loveseattv.db");
    const database = openDatabase(file);
    expect(database.ping()).toBe(true);
    expect(fs.existsSync(file)).toBe(true);
    database.close();
    const reader = new DatabaseSync(file);
    expect(reader.prepare("PRAGMA journal_mode").get()).toMatchObject({ journal_mode: "wal" });
    reader.close();
  });

  it("throws DatabaseOpenError naming the path when the parent is a file", () => {
    const blocker = path.join(tempDir(), "file");
    fs.writeFileSync(blocker, "");
    const input = path.join(blocker, "loveseattv.db");
    const error = thrownBy(() => openDatabase(input));
    expect(error).toBeInstanceOf(DatabaseOpenError);
    expect((error as DatabaseOpenError).path).toBe(input);
    expect((error as DatabaseOpenError).message).toContain(input);
    expect((error as DatabaseOpenError).cause).toBeDefined();
  });

  it("enables foreign keys and a 5000 ms busy timeout", () => {
    const database = openDatabase(":memory:");
    expect(database.orm.get(sql`PRAGMA foreign_keys`)).toEqual({ foreign_keys: 1 });
    expect(database.orm.get(sql`PRAGMA busy_timeout`)).toEqual({ timeout: 5000 });
    database.close();
  });

  // Root ignores file modes. The gate runs the tests as the node user, so it runs this one.
  it.skipIf(process.getuid?.() === 0)("throws DatabaseOpenError for a read-only file", () => {
    const file = path.join(tempDir(), "readonly.db");
    openDatabase(file).close();
    fs.chmodSync(file, 0o444);
    const error = thrownBy(() => openDatabase(file));
    expect(error).toBeInstanceOf(DatabaseOpenError);
    expect((error as DatabaseOpenError).path).toBe(file);
  });
});
