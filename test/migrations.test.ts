import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../src/db.ts";
import { applyMigrations } from "../src/migrations.ts";
import { testDatabase, useTempDir } from "./helpers.ts";

const tempDir = useTempDir("loveseattv-migrations-");

function tableNames(database: ReturnType<typeof testDatabase>): string[] {
  const rows = database.orm.all<{ name: string }>(
    "select name from sqlite_master where type = 'table' order by name",
  );
  return rows.map((row) => row.name);
}

describe("applyMigrations", () => {
  it("creates the pairing tables on a fresh database", () => {
    const database = testDatabase();
    expect(tableNames(database)).toEqual(expect.arrayContaining(["devices", "pairing_codes"]));
    database.close();
  });

  it("is a no-op the second time", () => {
    const database = testDatabase();
    expect(() => applyMigrations(database)).not.toThrow();
    database.close();
  });

  it("keeps rows across a close and reopen", () => {
    const file = path.join(tempDir(), "kept.db");
    const first = openDatabase(file);
    applyMigrations(first);
    first.orm.run(
      "insert into devices (id, name, token_hash, paired_at) values ('d1', 'Den', 'h', '2026-12-14T00:00:00.000Z')",
    );
    first.close();

    const second = openDatabase(file);
    applyMigrations(second);
    const rows = second.orm.all<{ id: string }>("select id from devices");
    expect(rows).toEqual([{ id: "d1" }]);
    second.close();
  });
});

describe("drizzle/ migrations", () => {
  it("match src/schema.ts: drizzle-kit generate finds nothing new", () => {
    const out = path.join(tempDir(), "drizzle");
    fs.cpSync("drizzle", out, { recursive: true });
    const before = fs.readdirSync(out).sort();

    execFileSync(
      "node_modules/.bin/drizzle-kit",
      ["generate", "--dialect", "sqlite", "--schema", "src/schema.ts", "--out", out],
      { encoding: "utf8", env: { PATH: process.env["PATH"] ?? "", HOME: tempDir() } },
    );

    expect(fs.readdirSync(out).sort()).toEqual(before);
  });
});
