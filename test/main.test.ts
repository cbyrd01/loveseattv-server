import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "loveseattv-main-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function runMain(env: Record<string, string>) {
  const result = spawnSync(process.execPath, ["src/main.ts"], {
    env: { PATH: process.env["PATH"] ?? "", LOG_LEVEL: "info", ...env },
    encoding: "utf8",
    timeout: 15_000,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe("src/main.ts", () => {
  it("exits 1 naming PORT, without echoing its value, when PORT is invalid", () => {
    const { status, output } = runMain({ PORT: "abc", DATABASE_PATH: ":memory:" });
    expect(status).toBe(1);
    expect(output).toContain("PORT");
    expect(output).not.toContain("abc");
  });

  it("exits 1 naming the path when the database cannot be opened", () => {
    const blocker = path.join(dir, "file");
    fs.writeFileSync(blocker, "");
    const databasePath = path.join(blocker, "db.sqlite");
    const { status, output } = runMain({ DATABASE_PATH: databasePath, PORT: "8080" });
    expect(status).toBe(1);
    expect(output).toContain(databasePath);
  });
});
