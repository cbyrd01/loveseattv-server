import { createApp } from "../../src/app.ts";
import { startPairing } from "../../src/auth/pairing.ts";
import { createLogger } from "../../src/logger.ts";
import { logSink, testDatabase } from "../helpers.ts";

const T0 = new Date("2026-12-14T12:00:00.000Z");

/** An app on an in-memory database, a movable clock and a log sink. */
export function setupApp() {
  const database = testDatabase();
  const sink = logSink();
  const clock = { now: T0 };
  const app = createApp({
    logger: createLogger("info", sink.stream),
    ping: () => database.ping(),
    version: "0.1.0",
    orm: database.orm,
    now: () => clock.now,
  });
  const post = (code: string, deviceName: unknown = "TV") =>
    app.request("/api/v1/pairing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, deviceName }),
    });
  /** Opens a code and redeems it; returns the token and device id. */
  const pair = async (deviceName = "TV") => {
    const { code } = startPairing(database.orm, clock.now);
    const response = await post(code, deviceName);
    return (await response.json()) as { token: string; deviceId: string };
  };
  const authed = (path: string, token: string, method = "GET", body?: unknown) =>
    app.request(path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { app, orm: database.orm, clock, sink, post, pair, authed };
}
