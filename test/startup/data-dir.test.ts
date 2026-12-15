import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_GID,
  APP_UID,
  type ProcessOps,
  prepareDataDir,
  realOps,
} from "../../src/startup/data-dir.ts";
import { thrownBy, useTempDir } from "../helpers.ts";

type Fake = { ops: ProcessOps; calls: string[] };

function fake(options: {
  uid: number;
  gid?: number;
  existing?: string[];
  writable?: boolean;
  chownError?: Error;
  mkdirError?: Error;
  setuidError?: Error;
  uidAfterSetuid?: number;
  realpaths?: Record<string, string>;
}): Fake {
  const calls: string[] = [];
  const existing = options.existing ?? [];
  let uid = options.uid;
  const ops: ProcessOps = {
    getuid: () => uid,
    getgid: () => options.gid ?? options.uid,
    mkdir: (dir) => {
      calls.push(`mkdir ${dir}`);
      if (options.mkdirError) throw options.mkdirError;
    },
    chown: (path, uid, gid) => {
      calls.push(`chown ${path} ${uid} ${gid}`);
      if (options.chownError) throw options.chownError;
    },
    exists: (path) => existing.includes(path),
    realpath: (path) => options.realpaths?.[path] ?? path,
    writable: (dir) => {
      calls.push(`writable ${dir}`);
      return options.writable ?? true;
    },
    setgroups: (groups) => calls.push(`setgroups ${JSON.stringify(groups)}`),
    setgid: (gid) => calls.push(`setgid ${gid}`),
    setuid: (id) => {
      calls.push(`setuid ${id}`);
      if (options.setuidError) throw options.setuidError;
      uid = options.uidAfterSetuid ?? id;
    },
  };
  return { ops, calls };
}

describe("prepareDataDir", () => {
  it("as root, refuses a data folder reached through a symlink", () => {
    const { ops, calls } = fake({ uid: 0, realpaths: { "/data/sub": "/etc" } });
    expect(prepareDataDir("/data/sub/loveseattv.db", ops)).toEqual({
      ok: false,
      problem:
        "the data folder /data/sub resolves to /etc through a symlink: as root, the server takes ownership only of a real folder",
    });
    expect(calls.filter((call) => /^(chown|setuid)/.test(call))).toEqual([]);
  });

  it("as root with an in-memory database, still drops to the app user", () => {
    const { ops, calls } = fake({ uid: 0 });
    expect(prepareDataDir(":memory:", ops)).toEqual({ ok: true });
    expect(calls).toEqual([`setgroups []`, `setgid ${APP_GID}`, `setuid ${APP_UID}`]);
  });

  it("as another user with an in-memory database, does nothing", () => {
    const { ops, calls } = fake({ uid: 1000 });
    expect(prepareDataDir(":memory:", ops)).toEqual({ ok: true });
    expect(calls).toEqual([]);
  });

  it("as root, takes ownership then drops to the app user", () => {
    const { ops, calls } = fake({
      uid: 0,
      existing: ["/data/loveseattv.db", "/data/loveseattv.db-wal"],
    });
    expect(prepareDataDir("/data/loveseattv.db", ops)).toEqual({ ok: true });
    expect(calls).toEqual([
      "mkdir /data",
      `chown /data ${APP_UID} ${APP_GID}`,
      `chown /data/loveseattv.db ${APP_UID} ${APP_GID}`,
      `chown /data/loveseattv.db-wal ${APP_UID} ${APP_GID}`,
      "setgroups []",
      `setgid ${APP_GID}`,
      `setuid ${APP_UID}`,
      "writable /data",
    ]);
  });

  it("as another user, never changes owner or identity", () => {
    const { ops, calls } = fake({ uid: 1000 });
    expect(prepareDataDir("/data/loveseattv.db", ops)).toEqual({ ok: true });
    expect(calls).toEqual(["mkdir /data", "writable /data"]);
  });

  it("reports an unwritable folder", () => {
    const { ops } = fake({ uid: 1000, gid: 1000, writable: false });
    expect(prepareDataDir("/data/loveseattv.db", ops)).toEqual({
      ok: false,
      problem:
        "the data folder /data is not writable by uid 1000 gid 1000: make it owned by that user, or run the container with --user set to the folder's owner",
    });
  });

  it("as root, creates a missing folder before taking ownership", () => {
    const { ops, calls } = fake({ uid: 0 });
    prepareDataDir("/data/loveseattv.db", ops);
    expect(calls.indexOf("mkdir /data")).toBe(0);
    expect(calls.indexOf(`chown /data ${APP_UID} ${APP_GID}`)).toBe(1);
  });

  it("as another user, reports a folder it cannot create", () => {
    const { ops } = fake({
      uid: 1000,
      mkdirError: Object.assign(new Error("denied"), { code: "EACCES" }),
    });
    const result = prepareDataDir("/data/loveseattv.db", ops);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem).toContain("/data");
  });

  it("fails when setuid throws", () => {
    const { ops } = fake({
      uid: 0,
      setuidError: Object.assign(new Error("denied"), { code: "EPERM" }),
    });
    const result = prepareDataDir("/data/loveseattv.db", ops);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem).toContain("/data");
      expect(result.problem).toContain("EPERM");
    }
  });

  it("fails when the process is still root after setuid", () => {
    const { ops } = fake({ uid: 0, uidAfterSetuid: 0 });
    expect(prepareDataDir("/data/loveseattv.db", ops).ok).toBe(false);
  });

  it("reports a failed chown without dropping privileges", () => {
    const { ops, calls } = fake({
      uid: 0,
      chownError: Object.assign(new Error("denied"), { code: "EPERM" }),
    });
    const result = prepareDataDir("/data/loveseattv.db", ops);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem).toContain("/data");
      expect(result.problem).toContain("cannot take ownership");
    }
    expect(calls.some((call) => call.startsWith("setuid"))).toBe(false);
  });
});

describe("realOps", () => {
  const tempDir = useTempDir("data-dir.");

  it("checks the file system", () => {
    const dir = tempDir();
    expect(realOps.exists("/")).toBe(true);
    expect(realOps.exists(path.join(dir, "missing"))).toBe(false);
    expect(realOps.writable(dir)).toBe(true);
    expect(realOps.writable(path.join(dir, "missing"))).toBe(false);
    realOps.mkdir(path.join(dir, "a", "b"));
    expect(realOps.exists(path.join(dir, "a", "b"))).toBe(true);
  });

  it("resolves a symlinked folder to its target", () => {
    const dir = fs.realpathSync(tempDir());
    fs.mkdirSync(path.join(dir, "real"));
    fs.symlinkSync(path.join(dir, "real"), path.join(dir, "link"));
    expect(realOps.realpath(path.join(dir, "link"))).toBe(path.join(dir, "real"));
  });

  it("changes the owner of a symlink, never of what it points to", () => {
    const link = path.join(tempDir(), "loveseattv.db-shm");
    fs.symlinkSync(path.join(tempDir(), "missing"), link);
    // Following the link would fail with ENOENT: its target doesn't exist.
    expect(
      thrownBy(() => realOps.chown(link, process.getuid?.() ?? 0, process.getgid?.() ?? 0)),
    ).toBeUndefined();
  });
});
