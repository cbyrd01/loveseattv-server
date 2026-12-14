import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { ensureBuiltInGroups } from "../../src/profiles/seed.ts";
import { listWatchGroups, updateWatchGroup } from "../../src/profiles/watch-groups.ts";
import { watchGroups } from "../../src/schema.ts";
import { makeProfile, T0, testDatabase } from "../helpers.ts";

const at = (ms: number) => new Date(T0.getTime() + ms);

type Orm = ReturnType<typeof testDatabase>["orm"];

function setup() {
  const { orm } = testDatabase();
  ensureBuiltInGroups(orm, T0);
  return orm;
}

function together(orm: Orm) {
  const group = listWatchGroups(orm)[0];
  if (group === undefined) {
    throw new Error("no group");
  }
  return group;
}

describe("listWatchGroups", () => {
  it("lists Together with its members in profile order", () => {
    const orm = setup();
    const a = makeProfile(orm, "A", at(0));
    const b = makeProfile(orm, "B", at(1000));
    const group = together(orm);
    expect(group.name).toBe("Together");
    expect(group.avatar).toEqual({ kind: "color", color: "velvet" });
    expect(group.memberIds).toEqual([a.id, b.id]);
  });

  it("reads a bad stored avatar as slate and reports it once", () => {
    const orm = setup();
    const id = together(orm).id;
    orm.update(watchGroups).set({ avatar: "nonsense" }).where(eq(watchGroups.id, id)).run();
    const onUnreadable = vi.fn();
    const group = listWatchGroups(orm, onUnreadable)[0];
    expect(group?.avatar).toEqual({ kind: "color", color: "slate" });
    expect(onUnreadable).toHaveBeenCalledTimes(1);
    expect(onUnreadable).toHaveBeenCalledWith(id);
  });
});

describe("updateWatchGroup", () => {
  it("empties the group with an empty memberIds", () => {
    const orm = setup();
    makeProfile(orm, "A", at(0));
    const id = together(orm).id;
    const result = updateWatchGroup(orm, T0, id, { memberIds: [] });
    expect(result).toMatchObject({ ok: true, group: { memberIds: [] } });
    expect(together(orm).memberIds).toEqual([]);
  });

  it("stores [b, a] and lists them as [a, b]", () => {
    const orm = setup();
    const a = makeProfile(orm, "A", at(0));
    const b = makeProfile(orm, "B", at(1000));
    const id = together(orm).id;
    updateWatchGroup(orm, T0, id, { memberIds: [] });
    const result = updateWatchGroup(orm, T0, id, { memberIds: [b.id, a.id] });
    expect(result).toMatchObject({ ok: true, group: { memberIds: [a.id, b.id] } });
    expect(together(orm).memberIds).toEqual([a.id, b.id]);
  });

  it("names the first unknown member and changes nothing", () => {
    const orm = setup();
    const a = makeProfile(orm, "A", at(0));
    const id = together(orm).id;
    const result = updateWatchGroup(orm, T0, id, { name: "Changed", memberIds: [a.id, "nope"] });
    expect(result).toEqual({ ok: false, reason: "unknown-member", index: 1 });
    expect(together(orm).memberIds).toEqual([a.id]);
    expect(together(orm).name).toBe("Together");
  });

  it("renames and recolours while keeping members", () => {
    const orm = setup();
    const a = makeProfile(orm, "A", at(0));
    const id = together(orm).id;
    const result = updateWatchGroup(orm, T0, id, {
      name: "Family",
      avatar: { kind: "color", color: "teal" },
    });
    expect(result).toEqual({
      ok: true,
      group: { id, name: "Family", avatar: { kind: "color", color: "teal" }, memberIds: [a.id] },
    });
  });

  it("answers watch-group-not-found for an unknown id", () => {
    const orm = setup();
    expect(updateWatchGroup(orm, T0, "nope", { name: "x" })).toEqual({
      ok: false,
      reason: "watch-group-not-found",
    });
  });
});
