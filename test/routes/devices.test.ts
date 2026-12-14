import { describe, expect, it } from "vitest";
import { setupApp } from "./support.ts";

describe("device routes", () => {
  it("gives two devices with one name different ids and tokens; delete leaves the other", async () => {
    const { pair, authed } = setupApp();
    const a = await pair("TV");
    const b = await pair("TV");
    expect(a.deviceId).not.toBe(b.deviceId);
    expect(a.token).not.toBe(b.token);
    expect((await authed("/api/v1/devices/current", a.token, "DELETE")).status).toBe(204);
    expect((await authed("/api/v1/devices/current", b.token)).status).toBe(200);
  });

  it("returns the device without side effects", async () => {
    const { pair, authed, clock } = setupApp();
    const { token, deviceId } = await pair(" Living room ");
    const response = await authed("/api/v1/devices/current", token);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      deviceId,
      name: "Living room",
      pairedAt: clock.now.toISOString(),
    });
    expect((await authed("/api/v1/devices/current", token)).status).toBe(200);
  });

  it("deletes the device: 204 with an empty body, then 401", async () => {
    const { pair, authed } = setupApp();
    const { token } = await pair();
    const response = await authed("/api/v1/devices/current", token, "DELETE");
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect((await authed("/api/v1/devices/current", token)).status).toBe(401);
  });

  it("answers an unknown /api/v1 path with 404 once authorised", async () => {
    const { pair, authed } = setupApp();
    const { token } = await pair();
    expect((await authed("/api/v1/nope", token)).status).toBe(404);
  });
});
