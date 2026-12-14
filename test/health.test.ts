import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { createLogger } from "../src/logger.ts";
import { SERVER_NAME } from "../src/routes/health.ts";

const silent = new Writable({
  write(_chunk, _encoding, callback) {
    callback();
  },
});

function appWithPing(ping: () => boolean) {
  return createApp({ logger: createLogger("info", silent), ping, version: "0.1.0" });
}

describe("GET /health", () => {
  it("answers 200 when the database responds", async () => {
    const response = await appWithPing(() => true).request("/health");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({
      status: "ok",
      name: SERVER_NAME,
      version: "0.1.0",
    });
  });

  it("answers 503 when the database does not respond", async () => {
    const response = await appWithPing(() => false).request("/health");
    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({
      status: "unavailable",
      name: SERVER_NAME,
      version: "0.1.0",
    });
  });
});
