import { describe, expect, it } from "vitest";
import { DeviceNameSchema, MAX_DEVICE_NAME } from "../../src/auth/device-name.ts";

describe("DeviceNameSchema", () => {
  it("trims", () => {
    expect(DeviceNameSchema.parse("  Living room  ")).toBe("Living room");
  });

  it("normalises to NFC", () => {
    expect(DeviceNameSchema.parse("Café")).toBe("Café");
  });

  it.each([
    ["empty", ""],
    ["blank", "   "],
    ["NUL", "a\u0000b"],
    ["newline", "a\nb"],
    ["line separator", "a b"],
    ["paragraph separator", "a b"],
    ["right-to-left override", "a‮b"],
    ["zero-width space", "a​b"],
    ["65 characters", "a".repeat(65)],
  ])("rejects %s", (_label, value) => {
    expect(DeviceNameSchema.safeParse(value).success).toBe(false);
  });

  it.each([
    ["a ZWJ emoji sequence", "\u{1F468}‍\u{1F469}‍\u{1F467}"],
    ["64 ASCII characters", "a".repeat(64)],
    ["64 astral code points", "\u{1F600}".repeat(64)],
  ])("accepts %s", (_label, value) => {
    expect(DeviceNameSchema.safeParse(value).success).toBe(true);
  });

  it("rejects 65 astral code points", () => {
    expect(DeviceNameSchema.safeParse("\u{1F600}".repeat(65)).success).toBe(false);
  });

  it("names the rule and never echoes the value", () => {
    const result = DeviceNameSchema.safeParse("secret\u0000name");
    expect(result.success).toBe(false);
    const text = JSON.stringify(result.error?.issues);
    expect(text).not.toContain("secret");
    expect(text).toContain("control");
  });

  it("exposes the limit", () => {
    expect(MAX_DEVICE_NAME).toBe(64);
  });
});
