import path from "node:path";
import { count, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../../src/db.ts";
import { applyMigrations } from "../../src/migrations.ts";
import { storeAvatar } from "../../src/profiles/avatar.ts";
import {
  createProfile,
  deleteProfile,
  listProfiles,
  MAX_PROFILES,
  nextColor,
  type Profile,
  updateProfile,
} from "../../src/profiles/profiles.ts";
import { profiles, watchGroupMembers } from "../../src/schema.ts";
import { testDatabase, useTempDir } from "../helpers.ts";

const T0 = new Date("2026-12-14T10:00:00.000Z");
const later = (ms: number) => new Date(T0.getTime() + ms);
const ignore = () => undefined;

type Orm = ReturnType<typeof testDatabase>["orm"];

function create(orm: Orm, name: string, at = T0): Profile {
  const result = createProfile(orm, at, name);
  if (!result.ok) {
    throw new Error(`expected ok, got ${result.reason}`);
  }
  return result.profile;
}

function memberIds(orm: Orm): string[] {
  return orm
    .select({ id: watchGroupMembers.profileId })
    .from(watchGroupMembers)
    .all()
    .map((row) => row.id);
}

function profileCount(orm: Orm): number {
  return orm.select({ n: count() }).from(profiles).get()?.n ?? 0;
}

const tempDir = useTempDir("loveseattv-profiles-");

describe("nextColor", () => {
  it("picks the first token when nothing is used", () => {
    expect(nextColor([])).toBe("coral");
  });

  it("moves on to the next least-used token", () => {
    expect(nextColor(["coral"])).toBe("marigold");
  });

  it("returns to coral once every non-velvet token is used once", () => {
    expect(
      nextColor(["coral", "marigold", "olive", "sage", "teal", "sky", "indigo", "plum", "slate"]),
    ).toBe("coral");
  });

  it("counts velvet but never picks it", () => {
    expect(nextColor(["velvet"])).toBe("coral");
  });
});

describe("createProfile", () => {
  it("assigns colours in palette order and stores the name and time", () => {
    const { orm } = testDatabase();
    const first = create(orm, "Ann");
    const second = create(orm, "Bo", later(1));
    expect(first).toMatchObject({
      name: "Ann",
      avatar: { kind: "color", color: "coral" },
      createdAt: T0.toISOString(),
    });
    expect(second.avatar).toEqual({ kind: "color", color: "marigold" });
  });

  it("adds the first two profiles to Together and not the third", () => {
    const { orm } = testDatabase();
    const a = create(orm, "A");
    const b = create(orm, "B");
    create(orm, "C");
    expect(memberIds(orm).sort()).toEqual([a.id, b.id].sort());
  });

  it("leaves a fourth profile out of Together after one of two members is deleted when a third existed", () => {
    const { orm } = testDatabase();
    create(orm, "A");
    const b = create(orm, "B");
    create(orm, "C");
    deleteProfile(orm, b.id);
    const d = create(orm, "D");
    expect(memberIds(orm)).not.toContain(d.id);
  });

  it("adds a profile to Together when fewer than two profiles exist", () => {
    const { orm } = testDatabase();
    create(orm, "A");
    const b = create(orm, "B");
    deleteProfile(orm, b.id);
    const d = create(orm, "D");
    expect(memberIds(orm)).toContain(d.id);
  });

  it("refuses the 13th profile", () => {
    const { orm } = testDatabase();
    for (let i = 0; i < MAX_PROFILES; i++) {
      create(orm, `P${i}`);
    }
    expect(createProfile(orm, T0, "Extra")).toEqual({ ok: false, reason: "too-many-profiles" });
    expect(profileCount(orm)).toBe(MAX_PROFILES);
  });

  it("allows only one create past the limit across two connections", () => {
    const file = path.join(tempDir(), "profiles.db");
    const a = openDatabase(file);
    applyMigrations(a);
    const b = openDatabase(file);
    for (let i = 0; i < MAX_PROFILES - 1; i++) {
      create(a.orm, `P${i}`);
    }
    const results = [createProfile(a.orm, T0, "X"), createProfile(b.orm, T0, "Y")];
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(profileCount(a.orm)).toBe(MAX_PROFILES);
    a.close();
    b.close();
  });

  it("adds exactly two profiles to Together across two connections", () => {
    const file = path.join(tempDir(), "together.db");
    const a = openDatabase(file);
    applyMigrations(a);
    const b = openDatabase(file);
    create(a.orm, "A");
    create(b.orm, "B");
    create(a.orm, "C");
    expect(memberIds(a.orm)).toHaveLength(2);
    a.close();
    b.close();
  });
});

describe("listProfiles", () => {
  it("orders by creation time, then id", () => {
    const { orm } = testDatabase();
    const same = [create(orm, "A"), create(orm, "B")];
    const earlier = create(orm, "C", later(-1000));
    const expected = [earlier.id, ...same.map((p) => p.id).sort()];
    expect(listProfiles(orm, ignore).map((p) => p.id)).toEqual(expected);
  });

  it("reads an unreadable avatar as slate and reports the id once", () => {
    const { orm } = testDatabase();
    const p = create(orm, "A");
    orm.update(profiles).set({ avatar: "{bad" }).where(eq(profiles.id, p.id)).run();
    const seen: string[] = [];
    const listed = listProfiles(orm, (id) => seen.push(id));
    expect(listed[0]?.avatar).toEqual({ kind: "color", color: "slate" });
    expect(seen).toEqual([p.id]);
  });
});

describe("updateProfile", () => {
  it("keeps the avatar when only the name changes", () => {
    const { orm } = testDatabase();
    const p = create(orm, "A");
    const result = updateProfile(orm, p.id, { name: "Z" }, ignore);
    expect(result).toEqual({ ok: true, profile: { ...p, name: "Z" } });
  });

  it("keeps the name when only the avatar changes", () => {
    const { orm } = testDatabase();
    const p = create(orm, "A");
    const avatar = { kind: "color", color: "plum" } as const;
    expect(updateProfile(orm, p.id, { avatar }, ignore)).toEqual({
      ok: true,
      profile: { ...p, avatar },
    });
    expect(listProfiles(orm, ignore)[0]?.avatar).toEqual(avatar);
  });

  it("reports an unknown id", () => {
    const { orm } = testDatabase();
    expect(updateProfile(orm, "nope", { name: "Z" }, ignore)).toEqual({
      ok: false,
      reason: "profile-not-found",
    });
  });

  it("stores avatars in the stored format", () => {
    const { orm } = testDatabase();
    const p = create(orm, "A");
    const stored = orm.select({ a: profiles.avatar }).from(profiles).get()?.a;
    expect(stored).toBe(storeAvatar(p.avatar));
  });
});

describe("deleteProfile", () => {
  it("removes a Together member and keeps the group with the other member", () => {
    const { orm } = testDatabase();
    const a = create(orm, "A");
    const b = create(orm, "B");
    expect(deleteProfile(orm, b.id)).toBe(true);
    expect(memberIds(orm)).toEqual([a.id]);
    expect(profileCount(orm)).toBe(1);
  });

  it("returns false for an unknown id", () => {
    const { orm } = testDatabase();
    expect(deleteProfile(orm, "nope")).toBe(false);
  });
});
