import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listDevices } from "../src/auth/devices.ts";
import { redeemCode } from "../src/auth/pairing.ts";
import { runCommand } from "../src/cli/commands.ts";
import { openDatabase } from "../src/db.ts";
import { createProfile } from "../src/profiles/profiles.ts";
import { listWatchGroups, updateWatchGroup } from "../src/profiles/watch-groups.ts";
import { testDatabase, useTempDir } from "./helpers.ts";

const now = new Date("2026-12-14T10:00:00.000Z");

function setup() {
  const database = testDatabase();
  const out: string[] = [];
  const err: string[] = [];
  const run = (args: string[]) =>
    runCommand(args, {
      orm: database.orm,
      now: () => now,
      out: (line) => out.push(line),
      err: (line) => err.push(line),
    });
  return { database, out, err, run };
}

describe("runCommand", () => {
  it("pair prints a code that redeems", () => {
    const { database, out, run } = setup();
    expect(run(["pair"])).toBe(0);
    expect(out).toHaveLength(1);
    const match = /^Pairing code: (\d{3}) (\d{3}) \(expires 10:10 UTC, single use\)$/.exec(
      out[0] ?? "",
    );
    expect(match).not.toBeNull();
    const code = `${match?.[1]}${match?.[2]}`;
    expect(redeemCode(database.orm, now, code, "Living room").ok).toBe(true);
  });

  it("devices says so when there are none", () => {
    const { out, run } = setup();
    expect(run(["devices"])).toBe(0);
    expect(out).toEqual(["No devices are paired."]);
  });

  it("devices lists id, name and pairedAt", () => {
    const { database, out, run } = setup();
    run(["pair"]);
    const code = out[0]?.replace(/\D/g, "").slice(0, 6) ?? "";
    redeemCode(database.orm, now, code, "Living room");
    out.length = 0;
    expect(run(["devices"])).toBe(0);
    const [device] = listDevices(database.orm);
    expect(out).toEqual([`${device?.id}  Living room  ${now.toISOString()}`]);
  });

  it("revoke removes a device", () => {
    const { database, out, run } = setup();
    run(["pair"]);
    redeemCode(database.orm, now, out[0]?.replace(/\D/g, "").slice(0, 6) ?? "", "Den");
    const id = listDevices(database.orm)[0]?.id ?? "";
    out.length = 0;
    expect(run(["revoke", id])).toBe(0);
    expect(out).toEqual([`Revoked ${id}`]);
    expect(listDevices(database.orm)).toEqual([]);
  });

  it("revoke of an unknown id exits 1", () => {
    const { err, run } = setup();
    expect(run(["revoke", "nope"])).toBe(1);
    expect(err).toHaveLength(1);
  });

  it("revoke without an id exits 2", () => {
    const { err, run } = setup();
    expect(run(["revoke"])).toBe(2);
    expect(err.join("\n")).toContain("Usage");
  });

  it.each([[[]], [["nope"]]])("%j exits 2 with usage", (args) => {
    const { err, run } = setup();
    expect(run(args)).toBe(2);
    expect(err.join("\n")).toContain("Usage");
  });
});

describe("profile commands", () => {
  function addProfile(database: ReturnType<typeof setup>["database"], name: string) {
    const result = createProfile(database.orm, now, name);
    if (!result.ok) {
      throw new Error(result.reason);
    }
    return result.profile;
  }

  it("profiles says so when there are none", () => {
    const { out, run } = setup();
    expect(run(["profiles"])).toBe(0);
    expect(out).toEqual(["No profiles."]);
  });

  it("profiles lists id, name, colour and createdAt", () => {
    const { database, out, run } = setup();
    const profile = addProfile(database, "Sam");
    expect(run(["profiles"])).toBe(0);
    expect(out).toEqual([`${profile.id}  Sam  ${profile.avatar.color}  ${now.toISOString()}`]);
  });

  it("watch-groups lists members with the right plural", () => {
    const { database, out, run } = setup();
    expect(run(["watch-groups"])).toBe(0);
    const group = listWatchGroups(database.orm, () => undefined)[0];
    expect(out).toEqual([`${group?.id}  Together  0 members`]);
    const profile = addProfile(database, "Sam");
    updateWatchGroup(
      database.orm,
      now,
      group?.id ?? "",
      { memberIds: [profile.id] },
      () => undefined,
    );
    out.length = 0;
    run(["watch-groups"]);
    expect(out).toEqual([`${group?.id}  Together  1 member`]);
  });

  it("delete-profile removes a profile, then reports it missing", () => {
    const { database, out, err, run } = setup();
    const profile = addProfile(database, "Sam");
    expect(run(["delete-profile", profile.id])).toBe(0);
    expect(out).toEqual([`Deleted ${profile.id}`]);
    expect(run(["delete-profile", profile.id])).toBe(1);
    expect(err).toEqual([`No profile with id ${profile.id}.`]);
  });

  it("delete-profile without an id exits 2", () => {
    const { err, run } = setup();
    expect(run(["delete-profile"])).toBe(2);
    expect(err).toEqual([
      "Usage: cli.ts pair | devices | revoke <deviceId> | profiles | watch-groups | delete-profile <profileId>",
    ]);
  });
});

describe("src/cli.ts", () => {
  const tempDir = useTempDir("loveseattv-cli-");

  it("pairs against a database file and creates both tables", () => {
    const databasePath = path.join(tempDir(), "cli.db");
    const result = spawnSync(process.execPath, ["src/cli.ts", "pair"], {
      env: { PATH: process.env["PATH"] ?? "", DATABASE_PATH: databasePath },
      encoding: "utf8",
      timeout: 15_000,
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(
      /^Pairing code: \d{3} \d{3} \(expires \d{2}:\d{2} UTC, single use\)\n$/,
    );
    const database = openDatabase(databasePath);
    expect(listDevices(database.orm)).toEqual([]);
    database.close();
  });

  it("exits 1 with the config problems on stderr", () => {
    const result = spawnSync(process.execPath, ["src/cli.ts", "pair"], {
      env: { PATH: process.env["PATH"] ?? "", PORT: "abc", DATABASE_PATH: ":memory:" },
      encoding: "utf8",
      timeout: 15_000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("PORT");
  });
});
