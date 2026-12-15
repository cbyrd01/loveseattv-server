import fs from "node:fs";
import { type Config, parseConfig } from "../config.ts";
import { configEnv, OPTIONS_PATH } from "./app-options.ts";
import { type ProcessOps, prepareDataDir, realOps } from "./data-dir.ts";

type Result = { ok: true; config: Config } | { ok: false; problems: string[] };

type StartupDeps = { readOptions: () => string; ops: ProcessOps };

const hostDeps: StartupDeps = {
  readOptions: () => fs.readFileSync(OPTIONS_PATH, "utf8"),
  ops: realOps,
};

// Everything that must happen before the database opens: the app options, the
// configuration, then the data folder (as root, this drops to the app user).
export function prepareStartup(
  env: Record<string, string | undefined>,
  deps: StartupDeps = hostDeps,
): Result {
  const merged = configEnv(env, deps.readOptions);
  if (!merged.ok) return merged;
  const parsed = parseConfig(merged.env);
  if (!parsed.ok) return parsed;
  const dir = prepareDataDir(parsed.config.databasePath, deps.ops);
  if (!dir.ok) return { ok: false, problems: [dir.problem] };
  return parsed;
}
