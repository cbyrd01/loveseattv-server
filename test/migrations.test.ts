import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../src/db.ts";
import { applyMigrations } from "../src/migrations.ts";
import { testDatabase, thrownBy, useTempDir } from "./helpers.ts";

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

  it("rejects a device without an id", () => {
    const database = testDatabase();
    const error = thrownBy(() =>
      database.orm.run(
        "insert into devices (id, name, token_hash, paired_at) values (null, 'Den', 'h', 'now')",
      ),
    );
    expect(String((error as Error).cause)).toMatch(/devices_id_not_null/);
    database.close();
  });

  it("deletes a profile's group memberships with the profile", () => {
    const database = testDatabase();
    database.orm.run(
      "insert into profiles (id, name, avatar, created_at) values ('p1', 'Sam', '{}', '2026-12-14T00:00:00.000Z')",
    );
    database.orm.run(
      "insert into watch_groups (id, key, name, avatar, created_at) values ('g1', null, 'Movie night', '{}', '2026-12-14T00:00:00.000Z')",
    );
    database.orm.run(
      "insert into watch_group_members (group_id, profile_id, added_at) values ('g1', 'p1', '2026-12-14T00:00:00.000Z')",
    );
    database.orm.run("delete from profiles where id = 'p1'");
    expect(database.orm.all("select * from watch_group_members")).toEqual([]);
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

function generate(schema: string, out: string): void {
  execFileSync(
    "node_modules/.bin/drizzle-kit",
    ["generate", "--dialect", "sqlite", "--schema", schema, "--out", out],
    { encoding: "utf8", env: { PATH: process.env["PATH"] ?? "", HOME: tempDir() } },
  );
}

describe("drizzle/ migrations", () => {
  it("match src/schema.ts: drizzle-kit generate finds nothing new", () => {
    const out = path.join(tempDir(), "drizzle");
    fs.cpSync("drizzle", out, { recursive: true });
    const before = fs.readdirSync(out).sort();

    generate("src/schema.ts", out);

    expect(fs.readdirSync(out).sort()).toEqual(before);
  });

  it("detects a schema that differs from the migrations", () => {
    const dir = tempDir();
    const out = path.join(dir, "drizzle");
    fs.cpSync("drizzle", out, { recursive: true });
    const before = fs.readdirSync(out).sort();
    fs.symlinkSync(path.resolve("node_modules"), path.join(dir, "node_modules"));
    const changed = path.join(dir, "schema.ts");
    const source = fs.readFileSync("src/schema.ts", "utf8");
    fs.writeFileSync(
      changed,
      source.replace(
        'name: text("name").notNull(),',
        'name: text("name").notNull(),\n  extra: text("extra"),',
      ),
    );

    generate(changed, out);

    expect(fs.readdirSync(out).length).toBe(before.length + 1);
  });
});
