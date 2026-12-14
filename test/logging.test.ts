import { describe, expect, it } from "vitest";
import { startPairing } from "../src/auth/pairing.ts";
import { sha256Hex } from "../src/auth/secrets.ts";
import { setupApp } from "./routes/support.ts";

describe("pairing logs", () => {
  it("log device ids and attempt counts, never secrets", async () => {
    const { orm, clock, sink, post, authed } = setupApp();
    const { code } = startPairing(orm, clock.now);
    const name = "Secret Name 77";
    const paired = (await (await post(code, name)).json()) as { token: string; deviceId: string };
    await authed("/api/v1/devices/current", paired.token);
    const second = startPairing(orm, clock.now).code;
    await post(second === "000000" ? "000001" : "000000", name);

    const text = sink.text();
    for (const secret of [paired.token, sha256Hex(paired.token), name, "Bearer"]) {
      expect(text).not.toContain(secret);
    }
    // Six random digits can match pino's `time` or `pid`, so compare whole field values.
    const values = sink.lines().flatMap((line) => Object.values(line).map(String));
    expect(values).not.toContain(code);
    expect(values).not.toContain(second);
    expect(text).toContain(paired.deviceId);
    const messages = sink.lines().map((line) => line.msg);
    expect(messages).toContain("device paired");
    expect(messages).toContain("wrong pairing code");
    const wrong = sink.lines().find((line) => line.msg === "wrong pairing code");
    expect(wrong).toMatchObject({ level: 40, failedAttempts: 1 });
  });

  it("logs a closed code with its attempt count and an unpair with the device id", async () => {
    const { orm, clock, sink, post, pair, authed } = setupApp();
    const { code } = startPairing(orm, clock.now);
    const bad = code === "000000" ? "000001" : "000000";
    for (let attempt = 1; attempt <= 5; attempt++) await post(bad);
    await post(code);
    const closed = sink.lines().filter((line) => line.msg === "pairing code closed");
    expect(closed.length).toBeGreaterThan(0);
    expect(closed[0]).toMatchObject({ level: 40, failedAttempts: 5 });
    const { token, deviceId } = await pair();
    await authed("/api/v1/devices/current", token, "DELETE");
    const unpaired = sink.lines().find((line) => line.msg === "device unpaired");
    expect(unpaired).toMatchObject({ level: 30, deviceId });
  });
});
