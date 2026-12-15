import fs from "node:fs";
import { describe, expect, it } from "vitest";
import type { ProcessOps } from "../../src/startup/data-dir.ts";
import { prepareStartup } from "../../src/startup/prepare.ts";

function fake(initialUid: number, writable = true) {
  let uid = initialUid;
  const calls: string[] = [];
  const ops: ProcessOps = {
    getuid: () => uid,
    getgid: () => uid,
    mkdir: () => {},
    chown: (path) => calls.push(`chown ${path}`),
    exists: () => false,
    realpath: (path) => path,
    writable: () => writable,
    setgroups: () => calls.push("setgroups"),
    setgid: (gid) => calls.push(`setgid ${gid}`),
    setuid: (id) => {
      calls.push(`setuid ${id}`);
      uid = id;
    },
  };
  return { ops, calls };
}

describe("prepareStartup", () => {
  it("as root in app mode, reads the options, then drops to the app user", () => {
    const { ops, calls } = fake(0);
    const readOptions = () => {
      calls.push("readOptions");
      return '{"log_level":"warn"}';
    };
    const result = prepareStartup(
      { SUPERVISOR_TOKEN: "t", DATABASE_PATH: "/data/loveseattv.db" },
      { readOptions, ops },
    );
    expect(result.ok && result.config.logLevel).toBe("warn");
    expect(calls[0]).toBe("readOptions");
    expect(calls.indexOf("setuid 65532")).toBeGreaterThan(0);
  });

  it("returns the config problems and touches nothing when PORT is invalid", () => {
    const { ops, calls } = fake(0);
    const result = prepareStartup(
      { PORT: "abc", DATABASE_PATH: "/data/loveseattv.db" },
      { readOptions: () => "{}", ops },
    );
    expect(result.ok).toBe(false);
    expect(calls).toEqual([]);
  });

  it("creates a missing data folder before anything else", () => {
    const { ops, calls } = fake(1000);
    ops.mkdir = (dir) => calls.push(`mkdir ${dir}`);
    prepareStartup({ DATABASE_PATH: "/data/loveseattv.db" }, { readOptions: () => "{}", ops });
    expect(calls[0]).toBe("mkdir /data");
  });

  it("returns the data folder problem when it is not writable", () => {
    const { ops } = fake(1000, false);
    const result = prepareStartup(
      { DATABASE_PATH: "/data/loveseattv.db" },
      { readOptions: () => "{}", ops },
    );
    expect(!result.ok && result.problems[0]).toContain("is not writable");
  });

  it.each(["src/main.ts", "src/cli.ts"])(
    "%s prepares the data folder before opening the database",
    (file) => {
      const source = fs.readFileSync(file, "utf8");
      const prepare = source.indexOf("prepareStartup(");
      expect(prepare).toBeGreaterThan(-1);
      expect(source.indexOf("openDatabase(")).toBeGreaterThan(prepare);
    },
  );
});
