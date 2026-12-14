import fs from "node:fs";
import path from "node:path";

export const APP_UID = 65532;
export const APP_GID = 65532;

export type ProcessOps = {
  getuid(): number;
  getgid(): number;
  chown(path: string, uid: number, gid: number): void;
  exists(path: string): boolean;
  writable(dir: string): boolean;
  setgroups(groups: number[]): void;
  setgid(gid: number): void;
  setuid(uid: number): void;
};

export const realOps: ProcessOps = {
  getuid: () => process.getuid?.() ?? -1,
  getgid: () => process.getgid?.() ?? -1,
  chown: (target, uid, gid) => fs.chownSync(target, uid, gid),
  exists: (target) => fs.existsSync(target),
  writable: (dir) => {
    try {
      fs.accessSync(dir, fs.constants.W_OK);
      return true;
    } catch {
      return false;
    }
  },
  setgroups: (groups) => process.setgroups?.(groups),
  setgid: (gid) => process.setgid?.(gid),
  setuid: (uid) => process.setuid?.(uid),
};

type Result = { ok: true } | { ok: false; problem: string };

// Root takes ownership of the data folder and any existing database files, then
// drops to the app user. Any other user must already be able to write the folder.
export function prepareDataDir(databasePath: string, ops: ProcessOps): Result {
  if (databasePath === ":memory:") return { ok: true };
  const dir = path.dirname(databasePath);
  if (ops.getuid() === 0) {
    try {
      for (const target of [dir, ...["", "-wal", "-shm"].map((s) => databasePath + s)]) {
        if (target === dir || ops.exists(target)) ops.chown(target, APP_UID, APP_GID);
      }
      ops.setgroups([]);
      ops.setgid(APP_GID);
      ops.setuid(APP_UID);
    } catch {
      return {
        ok: false,
        problem: `cannot take ownership of the data folder ${dir} or drop to uid ${APP_UID}: run the container as that user, or give it the privileges to chown the folder`,
      };
    }
  }
  if (!ops.writable(dir)) {
    return {
      ok: false,
      problem: `the data folder ${dir} is not writable by uid ${ops.getuid()} gid ${ops.getgid()}: make it owned by that user, or run the container with --user set to the folder's owner`,
    };
  }
  return { ok: true };
}
