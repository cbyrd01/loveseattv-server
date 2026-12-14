import { createHash, randomBytes, randomInt } from "node:crypto";

/** A bearer token: `lstv_` plus the base64url of 32 random bytes (43 characters). */
export function newToken(): string {
  return `lstv_${randomBytes(32).toString("base64url")}`;
}

/** A pairing code: six digits, zero-padded. */
export function newCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** The lowercase SHA-256 hex digest that tokens and codes are stored as. */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
