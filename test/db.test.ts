import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DatabaseOpenError, openDatabase } from "../src/db.ts";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "loveseattv-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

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
    const file = path.join(dir, "nested", "loveseattv.db");
    const database = openDatabase(file);
    expect(database.ping()).toBe(true);
    expect(fs.existsSync(file)).toBe(true);
    database.close();
    const reader = new DatabaseSync(file);
    expect(reader.prepare("PRAGMA journal_mode").get()).toMatchObject({ journal_mode: "wal" });
    reader.close();
  });

  it("throws DatabaseOpenError naming the path when the parent is a file", () => {
    const blocker = path.join(dir, "file");
    fs.writeFileSync(blocker, "");
    const input = path.join(blocker, "loveseattv.db");
    const error = (() => {
      try {
        openDatabase(input);
      } catch (caught) {
        return caught;
      }
    })();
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

  // Root ignores file modes, so the database would stay writable.
  it.skipIf(process.getuid?.() === 0)("throws DatabaseOpenError for a read-only file", () => {
    const file = path.join(dir, "readonly.db");
    openDatabase(file).close();
    fs.chmodSync(file, 0o444);
    const error = (() => {
      try {
        openDatabase(file);
      } catch (caught) {
        return caught;
      }
    })();
    expect(error).toBeInstanceOf(DatabaseOpenError);
    expect((error as DatabaseOpenError).path).toBe(file);
  });
});
