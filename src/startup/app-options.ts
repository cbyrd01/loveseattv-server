import { z } from "zod";

export const OPTIONS_PATH = "/data/options.json";

type Env = Record<string, string | undefined>;

export type ConfigEnv = { ok: true; env: Env } | { ok: false; problems: string[] };

const optionsSchema = z.object({ log_level: z.string().optional() });

export function isAppMode(env: Env): boolean {
  return (env["SUPERVISOR_TOKEN"] ?? "") !== "";
}

function fail(what: string): ConfigEnv {
  return { ok: false, problems: [`the app options at ${OPTIONS_PATH} ${what}`] };
}

// In app mode the Supervisor's options fill in what the environment leaves
// unset; the environment wins. Problems never quote the file's contents.
export function configEnv(env: Env, readOptions: () => string): ConfigEnv {
  if (!isAppMode(env)) return { ok: true, env };
  let text: string;
  try {
    text = readOptions();
  } catch {
    return fail("could not be read");
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail("are not valid");
  }
  const parsed = optionsSchema.safeParse(json);
  if (!parsed.success) return fail("are not valid");
  const mapped: Env =
    parsed.data.log_level === undefined ? {} : { LOG_LEVEL: parsed.data.log_level };
  return { ok: true, env: { ...mapped, ...env } };
}
