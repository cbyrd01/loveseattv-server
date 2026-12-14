import { describe, expect, it } from "vitest";
import { type Config, type LogLevel, parseConfig } from "../src/config.ts";

describe("parseConfig", () => {
  it("uses the defaults for an empty environment", () => {
    const logLevel: LogLevel = "info";
    const config: Config = {
      port: 8080,
      host: "0.0.0.0",
      logLevel,
      databasePath: "./data/loveseattv.db",
    };
    expect(parseConfig({})).toEqual({ ok: true, config });
  });

  it("reads every variable", () => {
    const result = parseConfig({
      PORT: "9090",
      HOST: "127.0.0.1",
      LOG_LEVEL: "debug",
      DATABASE_PATH: ":memory:",
    });
    expect(result).toEqual({
      ok: true,
      config: { port: 9090, host: "127.0.0.1", logLevel: "debug", databasePath: ":memory:" },
    });
  });

  it.each(["abc", "0", "70000", "80.5"])("rejects PORT=%s without echoing it", (value) => {
    const result = parseConfig({ PORT: value });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("PORT");
    expect(result.problems.join(" ")).not.toContain(value);
  });

  it("rejects an unknown LOG_LEVEL without echoing it", () => {
    const result = parseConfig({ LOG_LEVEL: "verbose" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("LOG_LEVEL");
    expect(result.problems.join(" ")).not.toContain("verbose");
  });

  it("rejects an empty DATABASE_PATH", () => {
    const result = parseConfig({ DATABASE_PATH: "" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems.join(" ")).toContain("DATABASE_PATH");
  });

  it("reports one problem per bad variable", () => {
    const result = parseConfig({ PORT: "x", LOG_LEVEL: "loud" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toHaveLength(2);
  });
});
