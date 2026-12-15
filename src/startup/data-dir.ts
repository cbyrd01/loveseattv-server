import fs from "node:fs";
import path from "node:path";

export const APP_UID = 65532;
export const APP_GID = 65532;

export type ProcessOps = {
  getuid(): number;
  getgid(): number;
  mkdir(dir: string): void;
  chown(path: string, uid: number, gid: number): void;
  exists(path: string): boolean;
  realpath(path: string): string;
  writable(dir: string): boolean;
  setgroups(groups: number[]): void;
  setgid(gid: number): void;
  setuid(uid: number): void;
};

function required<T>(fn: T | undefined, name: string): T {
  if (!fn) throw new Error(`process.${name} is not available`);
  return fn;
}

function errorCode(error: unknown): string {
  const code = error instanceof Error ? (error as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : "unknown";
}

export const realOps: ProcessOps = {
  getuid: () => process.getuid?.() ?? -1,
  getgid: () => process.getgid?.() ?? -1,
  mkdir: (dir) => {
    fs.mkdirSync(dir, { recursive: true });
  },
  // Never follows a symlink: the app user owns the data folder and could plant one.
  chown: (target, uid, gid) => fs.lchownSync(target, uid, gid),
  exists: (target) => fs.existsSync(target),
  realpath: (target) => fs.realpathSync(target),
  writable: (dir) => {
    try {
      fs.accessSync(dir, fs.constants.W_OK);
      return true;
    } catch {
      return false;
    }
  },
  setgroups: (groups) => required(process.setgroups, "setgroups")(groups),
  setgid: (gid) => required(process.setgid, "setgid")(gid),
  setuid: (uid) => required(process.setuid, "setuid")(uid),
};

type Result = { ok: true } | { ok: false; problem: string };

// Returns a problem instead of chowning through a symlinked folder: lchown leaves the last
// path component alone, but a symlink higher up would still lead root outside the data folder.
function takeOwnership(dir: string, databasePath: string, ops: ProcessOps): string | undefined {
  ops.mkdir(dir);
  const real = ops.realpath(dir);
  if (real !== path.resolve(dir)) {
    return `the data folder ${dir} resolves to ${real} through a symlink: as root, the server takes ownership only of a real folder`;
  }
  ops.chown(dir, APP_UID, APP_GID);
  for (const suffix of ["", "-wal", "-shm"]) {
    const file = databasePath + suffix;
    if (ops.exists(file)) ops.chown(file, APP_UID, APP_GID);
  }
  return undefined;
}

function dropPrivileges(ops: ProcessOps): void {
  ops.setgroups([]);
  ops.setgid(APP_GID);
  ops.setuid(APP_UID);
  if (ops.getuid() !== APP_UID) throw new Error("setuid did not change the uid");
}

function notWritable(dir: string, ops: ProcessOps): Result {
  return {
    ok: false,
    problem: `the data folder ${dir} is not writable by uid ${ops.getuid()} gid ${ops.getgid()}: make it owned by that user, or run the container with --user set to the folder's owner`,
  };
}

// Root creates the data folder, takes ownership of it and any existing database files,
// then always drops to the app user. Any other user must be able to create and write the folder.
export function prepareDataDir(databasePath: string, ops: ProcessOps): Result {
  const inMemory = databasePath === ":memory:";
  const dir = path.dirname(databasePath);
  const root = ops.getuid() === 0;
  try {
    const refused = root && !inMemory ? takeOwnership(dir, databasePath, ops) : undefined;
    if (refused !== undefined) return { ok: false, problem: refused };
    if (root) dropPrivileges(ops);
    else if (!inMemory) ops.mkdir(dir);
  } catch (error) {
    if (!root) return notWritable(dir, ops);
    return {
      ok: false,
      problem: `cannot take ownership of the data folder ${dir} or drop to uid ${APP_UID} (${errorCode(error)}): run the container as that user, or give it the privileges to chown the folder`,
    };
  }
  return inMemory || ops.writable(dir) ? { ok: true } : notWritable(dir, ops);
}
