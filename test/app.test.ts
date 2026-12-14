import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { createLogger } from "../src/logger.ts";

function setup() {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  const app = createApp({
    logger: createLogger("info", stream),
    ping: () => true,
    version: "0.1.0",
  });
  const text = () => chunks.join("");
  const lines = () =>
    text()
      .trim()
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line));
  return { app, text, lines };
}

describe("createApp", () => {
  it("answers an unknown path with a 404 problem", async () => {
    const { app } = setup();
    const response = await app.request("/nope");
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.json()).toEqual({ type: "about:blank", title: "Not Found", status: 404 });
  });

  it("answers a thrown error with a 500 problem and logs it", async () => {
    const { app, text, lines } = setup();
    app.get("/boom", () => {
      throw new Error("secret detail");
    });
    const response = await app.request("/boom");
    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.json()).toEqual({
      type: "about:blank",
      title: "Internal Server Error",
      status: 500,
    });
    const errors = lines().filter((line) => line.level === 50);
    expect(errors).toHaveLength(1);
    expect(errors[0].err.message).toBe("secret detail");
    expect(text()).toContain("secret detail");
  });

  it("logs one request line without headers", async () => {
    const { app, text, lines } = setup();
    await app.request("/health?token=zzz", {
      headers: { Authorization: "Bearer abc", Cookie: "a=b" },
    });
    const requests = lines().filter((line) => line.msg === "request");
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ method: "GET", path: "/health", status: 200 });
    expect(typeof requests[0].durationMs).toBe("number");
    expect(text()).not.toContain("abc");
    expect(text()).not.toContain("a=b");
    expect(text()).not.toContain("zzz");
  });
});
