import { describe, expect, it } from "vitest";
import { readAvatar } from "../../src/profiles/avatar.ts";
import { ensureBuiltInGroups, TOGETHER_KEY } from "../../src/profiles/seed.ts";
import { testDatabase } from "../helpers.ts";

type GroupRow = { id: string; key: string; name: string; avatar: string };

describe("ensureBuiltInGroups", () => {
  it("seeds Together on a migrated database", () => {
    const database = testDatabase();
    const rows = database.orm.all<GroupRow>("select id, key, name, avatar from watch_groups");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.key).toBe(TOGETHER_KEY);
    expect(rows[0]?.name).toBe("Together");
    expect(readAvatar(rows[0]?.avatar ?? "")).toEqual({ kind: "color", color: "velvet" });
    database.close();
  });

  it("leaves one row with the same id when run again", () => {
    const database = testDatabase();
    const before = database.orm.all<GroupRow>("select id, key, name, avatar from watch_groups");
    ensureBuiltInGroups(database.orm, new Date());
    const after = database.orm.all<GroupRow>("select id, key, name, avatar from watch_groups");
    expect(after).toEqual(before);
    database.close();
  });
});
