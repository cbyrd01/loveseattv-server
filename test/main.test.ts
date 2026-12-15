import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { useTempDir } from "./helpers.ts";

const tempDir = useTempDir("loveseattv-main-");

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

  it("exits 1 naming the data folder when the database cannot be opened", () => {
    const blocker = path.join(tempDir(), "file");
    fs.writeFileSync(blocker, "");
    const databasePath = path.join(blocker, "db.sqlite");
    const { status, output } = runMain({ DATABASE_PATH: databasePath, PORT: "8080" });
    expect(status).toBe(1);
    expect(output).toContain(blocker);
  });
});
