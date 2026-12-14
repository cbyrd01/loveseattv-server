import path from "node:path";
import { Worker } from "node:worker_threads";
import { count, eq, sql } from "drizzle-orm";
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
  updateProfile,
} from "../../src/profiles/profiles.ts";
import { profiles, watchGroupMembers, watchGroups } from "../../src/schema.ts";
import { makeProfile, T0, testDatabase, useTempDir } from "../helpers.ts";

const later = (ms: number) => new Date(T0.getTime() + ms);

type Orm = ReturnType<typeof testDatabase>["orm"];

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
    const first = makeProfile(orm, "Ann");
    const second = makeProfile(orm, "Bo", later(1));
    expect(first).toMatchObject({
      name: "Ann",
      avatar: { kind: "color", color: "coral" },
      createdAt: T0.toISOString(),
    });
    expect(second.avatar).toEqual({ kind: "color", color: "marigold" });
  });

  it("adds the first two profiles to Together and not the third", () => {
    const { orm } = testDatabase();
    const a = makeProfile(orm, "A");
    const b = makeProfile(orm, "B");
    makeProfile(orm, "C");
    expect(memberIds(orm).sort()).toEqual([a.id, b.id].sort());
  });

  it("leaves a fourth profile out of Together after one of two members is deleted when a third existed", () => {
    const { orm } = testDatabase();
    makeProfile(orm, "A");
    const b = makeProfile(orm, "B");
    makeProfile(orm, "C");
    deleteProfile(orm, b.id);
    const d = makeProfile(orm, "D");
    expect(memberIds(orm)).not.toContain(d.id);
  });

  it("adds a profile to Together when fewer than two profiles exist", () => {
    const { orm } = testDatabase();
    makeProfile(orm, "A");
    const b = makeProfile(orm, "B");
    deleteProfile(orm, b.id);
    const d = makeProfile(orm, "D");
    expect(memberIds(orm)).toContain(d.id);
  });

  it("stores avatars in the stored format", () => {
    const { orm } = testDatabase();
    const p = makeProfile(orm, "A");
    const stored = orm.select({ a: profiles.avatar }).from(profiles).get()?.a;
    expect(stored).toBe(storeAvatar(p.avatar));
  });

  it("refuses the 13th profile", () => {
    const { orm } = testDatabase();
    for (let i = 0; i < MAX_PROFILES; i++) {
      makeProfile(orm, `P${i}`);
    }
    expect(createProfile(orm, T0, "Extra")).toEqual({ ok: false, reason: "too-many-profiles" });
    expect(profileCount(orm)).toBe(MAX_PROFILES);
  });

  // The next two tests run the connections one after the other; they cover the count and Together
  // rules across connections, not lock timing (see the lock test below).
  it("allows only one create past the limit across two connections", () => {
    const file = path.join(tempDir(), "profiles.db");
    const a = openDatabase(file);
    applyMigrations(a);
    const b = openDatabase(file);
    for (let i = 0; i < MAX_PROFILES - 1; i++) {
      makeProfile(a.orm, `P${i}`);
    }
    const results = [createProfile(a.orm, T0, "X"), createProfile(b.orm, T0, "Y")];
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(profileCount(a.orm)).toBe(MAX_PROFILES);
    a.close();
    b.close();
  });

  it("waits for a concurrent writer's lock before it counts", () => {
    const file = path.join(tempDir(), "lock.db");
    const a = openDatabase(file);
    applyMigrations(a);
    const b = openDatabase(file);
    for (let i = 0; i < MAX_PROFILES - 1; i++) {
      makeProfile(a.orm, `P${i}`);
    }
    a.close();
    // A second thread takes the write lock, holds it for 300 ms, adds the 12th profile and
    // commits. A deferred transaction would count 11 and then fail to upgrade; an immediate one
    // waits and counts 12.
    const flag = new Int32Array(new SharedArrayBuffer(4));
    const worker = new Worker(
      `const { workerData } = require("node:worker_threads");
       const { DatabaseSync } = require("node:sqlite");
       const db = new DatabaseSync(workerData.file);
       db.exec("PRAGMA busy_timeout = 5000");
       db.exec("BEGIN IMMEDIATE");
       Atomics.store(workerData.flag, 0, 1);
       Atomics.notify(workerData.flag, 0);
       Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
       db.exec("INSERT INTO profiles (id, name, avatar, created_at) VALUES ('w', 'W', '{}', 'x')");
       db.exec("COMMIT");
       db.close();`,
      { eval: true, workerData: { file, flag } },
    );
    Atomics.wait(flag, 0, 0, 5000);
    b.orm.run(sql`PRAGMA busy_timeout = 3000`);
    const result = createProfile(b.orm, T0, "Late");
    expect(result).toEqual({ ok: false, reason: "too-many-profiles" });
    expect(profileCount(b.orm)).toBe(MAX_PROFILES);
    b.close();
    void worker.terminate();
  });

  it("adds exactly two profiles to Together across two connections", () => {
    const file = path.join(tempDir(), "together.db");
    const a = openDatabase(file);
    applyMigrations(a);
    const b = openDatabase(file);
    makeProfile(a.orm, "A");
    makeProfile(b.orm, "B");
    makeProfile(a.orm, "C");
    expect(memberIds(a.orm)).toHaveLength(2);
    a.close();
    b.close();
  });
});

describe("listProfiles", () => {
  it("orders by creation time, then id", () => {
    const { orm } = testDatabase();
    const same = [makeProfile(orm, "A"), makeProfile(orm, "B")];
    const earlier = makeProfile(orm, "C", later(-1000));
    const expected = [earlier.id, ...same.map((p) => p.id).sort()];
    expect(listProfiles(orm).map((p) => p.id)).toEqual(expected);
  });

  it("reads an unreadable avatar as slate and reports the id once", () => {
    const { orm } = testDatabase();
    const p = makeProfile(orm, "A");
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
    const p = makeProfile(orm, "A");
    const result = updateProfile(orm, p.id, { name: "Z" });
    expect(result).toEqual({ ok: true, profile: { ...p, name: "Z" } });
  });

  it("keeps the name when only the avatar changes", () => {
    const { orm } = testDatabase();
    const p = makeProfile(orm, "A");
    const avatar = { kind: "color", color: "plum" } as const;
    expect(updateProfile(orm, p.id, { avatar })).toEqual({
      ok: true,
      profile: { ...p, avatar },
    });
    expect(listProfiles(orm)[0]?.avatar).toEqual(avatar);
  });

  it("reports an unknown id", () => {
    const { orm } = testDatabase();
    expect(updateProfile(orm, "nope", { name: "Z" })).toEqual({
      ok: false,
      reason: "profile-not-found",
    });
  });
});

describe("deleteProfile", () => {
  it("removes a Together member and keeps the group with the other member", () => {
    const { orm } = testDatabase();
    const a = makeProfile(orm, "A");
    const b = makeProfile(orm, "B");
    expect(deleteProfile(orm, b.id)).toBe(true);
    expect(memberIds(orm)).toEqual([a.id]);
    expect(profileCount(orm)).toBe(1);
    expect(
      orm.select({ n: count() }).from(watchGroups).where(eq(watchGroups.key, "together")).get()?.n,
    ).toBe(1);
  });

  it("returns false for an unknown id", () => {
    const { orm } = testDatabase();
    expect(deleteProfile(orm, "nope")).toBe(false);
  });
});
