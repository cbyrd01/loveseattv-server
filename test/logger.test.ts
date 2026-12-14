import { describe, expect, it } from "vitest";
import { createLogger } from "../src/logger.ts";
import { logSink } from "./helpers.ts";

describe("createLogger", () => {
  it.each([
    ["token", { token: "s3cret" }, "s3cret"],
    ["apiKey", { apiKey: "k-123" }, "k-123"],
    ["password", { password: "hunter2" }, "hunter2"],
    ["nested token", { auth: { token: "s3cret" } }, "s3cret"],
    ["authorization header", { req: { headers: { authorization: "Bearer abc" } } }, "Bearer abc"],
    ["cookie header", { req: { headers: { cookie: "sid=abc" } } }, "sid=abc"],
  ])("removes %s", (_name, fields, secret) => {
    const out = logSink();
    createLogger("info", out.stream).info(fields, "x");
    expect(out.text()).not.toContain(secret);
    expect(out.lines()[0]).toMatchObject({ msg: "x" });
  });

  it("removes the token key along with its value", () => {
    const out = logSink();
    createLogger("info", out.stream).info({ token: "s3cret", keep: 1 }, "x");
    const line = out.lines()[0];
    expect(line).not.toHaveProperty("token");
    expect(line.keep).toBe(1);
  });

  it("writes nothing below the level", () => {
    const out = logSink();
    createLogger("warn", out.stream).info("x");
    expect(out.text()).toBe("");
  });
});
