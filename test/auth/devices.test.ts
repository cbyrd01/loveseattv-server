import { describe, expect, it } from "vitest";
import { deleteDevice, findDeviceByToken, listDevices } from "../../src/auth/devices.ts";
import { redeemCode, startPairing } from "../../src/auth/pairing.ts";
import { testDatabase } from "../helpers.ts";

const T0 = new Date("2026-12-14T10:00:00.000Z");

function pair(orm: ReturnType<typeof testDatabase>["orm"], name: string, at: Date) {
  const { code } = startPairing(orm, at);
  const result = redeemCode(orm, at, code, name);
  if (!result.ok) {
    throw new Error("expected ok");
  }
  return result;
}

describe("devices", () => {
  it("lists oldest first", () => {
    const { orm } = testDatabase();
    pair(orm, "Second", new Date(T0.getTime() + 1000));
    pair(orm, "First", T0);
    expect(listDevices(orm).map((device) => device.name)).toEqual(["First", "Second"]);
  });

  it("finds nothing for an unknown token", () => {
    const { orm } = testDatabase();
    expect(findDeviceByToken(orm, "lstv_nope")).toBeUndefined();
  });

  it("deletes a device once, then its token stops working", () => {
    const { orm } = testDatabase();
    const { token, deviceId } = pair(orm, "TV", T0);
    expect(deleteDevice(orm, deviceId)).toBe(true);
    expect(deleteDevice(orm, deviceId)).toBe(false);
    expect(findDeviceByToken(orm, token)).toBeUndefined();
  });
});
