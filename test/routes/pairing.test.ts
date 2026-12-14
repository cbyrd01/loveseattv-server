import { describe, expect, it } from "vitest";
import { CODE_LIFETIME_MS, startPairing } from "../../src/auth/pairing.ts";
import { wrongCode } from "../helpers.ts";
import { setupApp } from "./support.ts";

describe("POST /api/v1/pairing", () => {
  it("pairs with the right code and stores the normalised name", async () => {
    const { orm, clock, post, authed } = setupApp();
    const { code } = startPairing(orm, clock.now);
    const response = await post(code, " Living room ");
    expect(response.status).toBe(201);
    // RFC 6749 §5.1: a response carrying a token must not be cached.
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    const body = (await response.json()) as { token: string; deviceId: string };
    expect(body.token).toMatch(/^lstv_[A-Za-z0-9_-]{43}$/);
    const current = await authed("/api/v1/devices/current", body.token);
    expect(await current.json()).toMatchObject({ name: "Living room", deviceId: body.deviceId });
  });

  it("answers a wrong code with 400 invalid-code", async () => {
    const { orm, clock, post } = setupApp();
    const { code } = startPairing(orm, clock.now);
    const response = await post(wrongCode(code));
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.json()).toMatchObject({
      type: expect.stringMatching(/#invalid-code$/),
    });
  });

  it("answers an expired code with 400 expired-code", async () => {
    const { orm, clock, post } = setupApp();
    const { code } = startPairing(orm, clock.now);
    clock.now = new Date(clock.now.getTime() + CODE_LIFETIME_MS);
    const response = await post(code);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      type: expect.stringMatching(/#expired-code$/),
    });
  });

  it("answers the fifth wrong code with 429 and no Retry-After", async () => {
    const { orm, clock, post } = setupApp();
    const { code } = startPairing(orm, clock.now);
    for (let attempt = 1; attempt <= 4; attempt++) {
      expect((await post(wrongCode(code))).status).toBe(400);
    }
    const response = await post(wrongCode(code));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBeNull();
    expect(await response.json()).toMatchObject({
      type: expect.stringMatching(/#too-many-attempts$/),
    });
    expect((await post(code)).status).toBe(429);
  });

  it("rejects a code with a space with a pointer to /code", async () => {
    const { post } = setupApp();
    const response = await post("482 913");
    expect(response.status).toBe(400);
    const body = (await response.json()) as { type: string; errors: { pointer: string }[] };
    expect(body.type).toMatch(/#validation-failed$/);
    expect(body.errors.map((error) => error.pointer)).toEqual(["/code"]);
  });

  it("rejects a device name with a control character with a pointer to /deviceName", async () => {
    const { post } = setupApp();
    const response = await post("123456", "a\u202eb");
    expect(response.status).toBe(400);
    const body = (await response.json()) as { errors: { pointer: string }[] };
    expect(body.errors.map((error) => error.pointer)).toEqual(["/deviceName"]);
  });

  it("answers malformed JSON with 400", async () => {
    const { app } = setupApp();
    const response = await app.request("/api/v1/pairing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"code":',
    });
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.json()).toMatchObject({
      status: 400,
      errors: [{ pointer: "", detail: "The body is not valid JSON." }],
    });
  });

  it("answers a body over 16 KiB with 413", async () => {
    const { app } = setupApp();
    const response = await app.request("/api/v1/pairing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "123456", deviceName: "a".repeat(17 * 1024) }),
    });
    expect(response.status).toBe(413);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.json()).toEqual({
      type: "about:blank",
      title: "Content Too Large",
      status: 413,
    });
  });
});
