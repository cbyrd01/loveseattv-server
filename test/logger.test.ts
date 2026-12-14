import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger } from "../src/logger.ts";

function collector() {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  return { stream, text: () => chunks.join(""), lines: () => chunks.join("").trim().split("\n") };
}

describe("createLogger", () => {
  it.each([
    ["token", { token: "s3cret" }, "s3cret"],
    ["apiKey", { apiKey: "k-123" }, "k-123"],
    ["password", { password: "hunter2" }, "hunter2"],
    ["nested token", { auth: { token: "s3cret" } }, "s3cret"],
    ["authorization header", { req: { headers: { authorization: "Bearer abc" } } }, "Bearer abc"],
    ["cookie header", { req: { headers: { cookie: "sid=abc" } } }, "sid=abc"],
  ])("removes %s", (_name, fields, secret) => {
    const out = collector();
    createLogger("info", out.stream).info(fields, "x");
    expect(out.text()).not.toContain(secret);
    expect(JSON.parse(out.lines()[0] ?? "{}")).toMatchObject({ msg: "x" });
  });

  it("drops the key, not only the value", () => {
    const out = collector();
    createLogger("info", out.stream).info({ token: "s3cret", keep: 1 }, "x");
    const line = JSON.parse(out.lines()[0] ?? "{}");
    expect(line).not.toHaveProperty("token");
    expect(line.keep).toBe(1);
  });

  it("writes nothing below the level", () => {
    const out = collector();
    createLogger("warn", out.stream).info("x");
    expect(out.text()).toBe("");
  });
});
