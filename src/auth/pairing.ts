import { randomUUID, timingSafeEqual } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { devices, pairingCodes } from "../schema.ts";
import { newCode, newToken, sha256Hex } from "./secrets.ts";

export const CODE_LIFETIME_MS = 600_000;
const MAX_FAILED_ATTEMPTS = 5;

export type RedeemResult =
  | { ok: true; token: string; deviceId: string }
  | { ok: false; reason: "expired-code" }
  | { ok: false; reason: "invalid-code"; failedAttempts?: number }
  | { ok: false; reason: "too-many-attempts"; failedAttempts: number };

/**
 * Replaces any earlier code with a new one; at most one row stays in `pairing_codes`. The new
 * code always differs from the one it replaces, so whoever holds the old digits can't redeem it.
 */
export function startPairing(
  orm: NodeSQLiteDatabase,
  now: Date,
  draw: () => string = newCode,
): { code: string; expiresAt: string } {
  const expiresAt = new Date(now.getTime() + CODE_LIFETIME_MS).toISOString();
  return orm.transaction(
    (tx) => {
      const previous = tx.select({ codeHash: pairingCodes.codeHash }).from(pairingCodes).get();
      let code = draw();
      while (sha256Hex(code) === previous?.codeHash) code = draw();
      tx.delete(pairingCodes).run();
      tx.insert(pairingCodes)
        .values({ codeHash: sha256Hex(code), createdAt: now.toISOString(), expiresAt })
        .run();
      return { code, expiresAt };
    },
    { behavior: "immediate" },
  );
}

function hashesMatch(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

/**
 * Checks the latest code in the spec's order and pairs on a match. The check, the attempt count
 * and the use run in one `BEGIN IMMEDIATE` transaction. `deviceName` is already validated.
 */
export function redeemCode(
  orm: NodeSQLiteDatabase,
  now: Date,
  code: string,
  deviceName: string,
): RedeemResult {
  return orm.transaction(
    (tx): RedeemResult => {
      const row = tx.select().from(pairingCodes).orderBy(desc(pairingCodes.id)).get();
      if (row === undefined || row.usedAt !== null) {
        return { ok: false, reason: "invalid-code" };
      }
      const nowIso = now.toISOString();
      if (nowIso >= row.expiresAt) {
        return { ok: false, reason: "expired-code" };
      }
      if (row.failedAttempts >= MAX_FAILED_ATTEMPTS) {
        return { ok: false, reason: "too-many-attempts", failedAttempts: row.failedAttempts };
      }
      const where = eq(pairingCodes.id, row.id);
      if (!hashesMatch(sha256Hex(code), row.codeHash)) {
        const failedAttempts = row.failedAttempts + 1;
        tx.update(pairingCodes).set({ failedAttempts }).where(where).run();
        if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
          return { ok: false, reason: "too-many-attempts", failedAttempts };
        }
        return { ok: false, reason: "invalid-code", failedAttempts };
      }
      const token = newToken();
      const deviceId = randomUUID();
      tx.update(pairingCodes).set({ usedAt: nowIso }).where(where).run();
      tx.insert(devices)
        .values({ id: deviceId, name: deviceName, tokenHash: sha256Hex(token), pairedAt: nowIso })
        .run();
      return { ok: true, token, deviceId };
    },
    { behavior: "immediate" },
  );
}
