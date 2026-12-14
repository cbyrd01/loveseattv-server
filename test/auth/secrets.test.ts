import { describe, expect, it } from "vitest";
import { newCode, newToken, sha256Hex } from "../../src/auth/secrets.ts";

describe("newToken", () => {
  it("is lstv_ plus 43 base64url characters", () => {
    expect(newToken()).toMatch(/^lstv_[A-Za-z0-9_-]{43}$/);
  });

  it("gives distinct values", () => {
    const tokens = new Set(Array.from({ length: 1000 }, () => newToken()));
    expect(tokens.size).toBe(1000);
  });
});

describe("newCode", () => {
  it("is six digits, leading zeros included", () => {
    for (let i = 0; i < 1000; i++) {
      expect(newCode()).toMatch(/^[0-9]{6}$/);
    }
  });
});

describe("sha256Hex", () => {
  it("hashes to lowercase hex", () => {
    expect(sha256Hex("123456")).toBe(
      "8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92",
    );
  });
});
