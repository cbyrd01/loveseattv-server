import path from "node:path";
import { count } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { findDeviceByToken, listDevices } from "../../src/auth/devices.ts";
import { CODE_LIFETIME_MS, redeemCode, startPairing } from "../../src/auth/pairing.ts";
import { type Database, openDatabase } from "../../src/db.ts";
import { applyMigrations } from "../../src/migrations.ts";
import { devices, pairingCodes } from "../../src/schema.ts";
import { testDatabase, useTempDir, wrongCode } from "../helpers.ts";

const T0 = new Date("2026-12-14T10:00:00.000Z");
const later = (ms: number) => new Date(T0.getTime() + ms);

function codeRows(database: Database): number {
  return database.orm.select({ n: count() }).from(pairingCodes).get()?.n ?? 0;
}

const tempDir = useTempDir("loveseattv-pairing-");

describe("startPairing and redeemCode", () => {
  it("rejects a redeem when no code exists", () => {
    const { orm } = testDatabase();
    expect(redeemCode(orm, T0, "123456", "Apple TV")).toEqual({
      ok: false,
      reason: "invalid-code",
    });
  });

  it("pairs with the right code, stores the name and uses the code up", () => {
    const { orm } = testDatabase();
    const { code, expiresAt } = startPairing(orm, T0);
    expect(code).toMatch(/^\d{6}$/);
    expect(expiresAt).toBe(later(CODE_LIFETIME_MS).toISOString());
    const result = redeemCode(orm, later(1000), code, "Living room");
    if (!result.ok) {
      throw new Error(`expected ok, got ${result.reason}`);
    }
    expect(listDevices(orm)).toEqual([
      { id: result.deviceId, name: "Living room", pairedAt: later(1000).toISOString() },
    ]);
    expect(findDeviceByToken(orm, result.token)?.id).toBe(result.deviceId);
    expect(redeemCode(orm, later(2000), code, "Again")).toEqual({
      ok: false,
      reason: "invalid-code",
    });
    expect(listDevices(orm)).toHaveLength(1);
  });

  it("pairs 1 ms before expiry and refuses at the expiry instant", () => {
    const first = testDatabase();
    const a = startPairing(first.orm, T0);
    expect(redeemCode(first.orm, later(CODE_LIFETIME_MS - 1), a.code, "TV").ok).toBe(true);
    const second = testDatabase();
    const b = startPairing(second.orm, T0);
    expect(redeemCode(second.orm, later(CODE_LIFETIME_MS), b.code, "TV")).toEqual({
      ok: false,
      reason: "expired-code",
    });
  });

  it("counts wrong codes 1 to 4 and still pairs with the right one", () => {
    const { orm } = testDatabase();
    const { code } = startPairing(orm, T0);
    for (const attempt of [1, 2, 3, 4]) {
      expect(redeemCode(orm, T0, wrongCode(code), "TV")).toEqual({
        ok: false,
        reason: "invalid-code",
        failedAttempts: attempt,
      });
    }
    expect(redeemCode(orm, T0, code, "TV").ok).toBe(true);
  });

  it("closes the code on the fifth wrong attempt", () => {
    const { orm } = testDatabase();
    const { code } = startPairing(orm, T0);
    for (let attempt = 1; attempt <= 4; attempt++) {
      redeemCode(orm, T0, wrongCode(code), "TV");
    }
    expect(redeemCode(orm, T0, wrongCode(code), "TV")).toEqual({
      ok: false,
      reason: "too-many-attempts",
      failedAttempts: 5,
    });
    expect(redeemCode(orm, T0, code, "TV")).toEqual({
      ok: false,
      reason: "too-many-attempts",
      failedAttempts: 5,
    });
    expect(listDevices(orm)).toEqual([]);
  });

  it("shares the attempt limit between two connections on one file", () => {
    const file = path.join(tempDir(), "pairing.db");
    const a = openDatabase(file);
    applyMigrations(a);
    const b = openDatabase(file);
    const { code } = startPairing(a.orm, T0);
    const wrong = wrongCode(code);
    expect(redeemCode(a.orm, T0, wrong, "TV")).toMatchObject({ failedAttempts: 1 });
    expect(redeemCode(b.orm, T0, wrong, "TV")).toMatchObject({ failedAttempts: 2 });
    expect(redeemCode(a.orm, T0, wrong, "TV")).toMatchObject({ failedAttempts: 3 });
    expect(redeemCode(b.orm, T0, wrong, "TV")).toMatchObject({ failedAttempts: 4 });
    expect(redeemCode(a.orm, T0, wrong, "TV")).toMatchObject({ reason: "too-many-attempts" });
    expect(redeemCode(b.orm, T0, code, "TV")).toMatchObject({ reason: "too-many-attempts" });
    a.close();
    b.close();
  });

  it("keeps one code row and invalidates the earlier code", () => {
    const database = testDatabase();
    const first = startPairing(database.orm, T0);
    const second = startPairing(database.orm, T0);
    expect(codeRows(database)).toBe(1);
    expect(redeemCode(database.orm, T0, first.code, "TV").ok).toBe(false);
    expect(redeemCode(database.orm, T0, second.code, "TV").ok).toBe(true);
  });

  it("never replaces a code with the same digits", () => {
    const database = testDatabase();
    const draws = ["111111", "111111", "222222"];
    const draw = () => draws.shift() ?? "999999";
    expect(startPairing(database.orm, T0, draw).code).toBe("111111");
    const second = startPairing(database.orm, T0, draw);
    expect(second.code).toBe("222222");
    expect(redeemCode(database.orm, T0, "111111", "TV").ok).toBe(false);
  });

  it("stores hashes, not the code or the token", () => {
    const { orm } = testDatabase();
    const { code } = startPairing(orm, T0);
    const stored = orm.select().from(pairingCodes).get();
    expect(stored?.codeHash).not.toBe(code);
    expect(stored?.codeHash).toMatch(/^[0-9a-f]{64}$/);
    const result = redeemCode(orm, T0, code, "TV");
    if (!result.ok) {
      throw new Error("expected ok");
    }
    const device = orm.select().from(devices).get();
    expect(device?.tokenHash).not.toBe(result.token);
    expect(device?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });
});
