import { describe, expect, it } from "vitest";
import { configEnv, isAppMode, OPTIONS_PATH } from "../../src/startup/app-options.ts";

const APP = { SUPERVISOR_TOKEN: "x" };

describe("isAppMode", () => {
  it("is true only for a non-empty SUPERVISOR_TOKEN", () => {
    expect(isAppMode({})).toBe(false);
    expect(isAppMode({ SUPERVISOR_TOKEN: "" })).toBe(false);
    expect(isAppMode({ SUPERVISOR_TOKEN: "x" })).toBe(true);
  });
});

describe("configEnv", () => {
  it("returns the environment unchanged without reading options in standalone mode", () => {
    const env = { LOG_LEVEL: "info" };
    const result = configEnv(env, () => {
      throw new Error("must not be called");
    });
    expect(result).toEqual({ ok: true, env });
  });

  it("maps log_level to LOG_LEVEL in app mode", () => {
    const result = configEnv(APP, () => '{"log_level":"debug"}');
    expect(result).toEqual({
      ok: true,
      env: { ...APP, LOG_LEVEL: "debug" },
    });
  });

  it("lets the environment win over the options", () => {
    const result = configEnv({ ...APP, LOG_LEVEL: "warn" }, () => '{"log_level":"debug"}');
    expect(result.ok && result.env["LOG_LEVEL"]).toBe("warn");
  });

  it("ignores unknown option keys", () => {
    const result = configEnv(APP, () => '{"log_level":"debug","unknown":1}');
    expect(result.ok).toBe(true);
  });

  it("reports unreadable options without their contents", () => {
    const result = configEnv(APP, () => {
      throw Object.assign(new Error("ENOENT secret"), { code: "ENOENT" });
    });
    expect(result).toEqual({
      ok: false,
      problems: [`the app options at ${OPTIONS_PATH} could not be read`],
    });
  });

  it.each(["{not json", "[1]", '"s"', '{"log_level":5}'])(
    "reports invalid options %s without their contents",
    (text) => {
      const result = configEnv(APP, () => text);
      expect(result).toEqual({
        ok: false,
        problems: [`the app options at ${OPTIONS_PATH} are not valid`],
      });
    },
  );
});
