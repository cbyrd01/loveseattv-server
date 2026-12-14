import { z } from "zod";

const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

export type Config = {
  port: number;
  host: string;
  logLevel: LogLevel;
  databasePath: string;
};

export type ConfigResult = { ok: true; config: Config } | { ok: false; problems: string[] };

// What each variable expects. Problems quote this text, never the value they were given.
const EXPECTATIONS = {
  PORT: "must be an integer from 1 to 65535",
  HOST: "must not be empty",
  LOG_LEVEL: `must be one of ${LOG_LEVELS.join(", ")}`,
  DATABASE_PATH: "must not be empty",
} as const;

const port = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(65535));

const schema = z.object({
  PORT: port.default(8080),
  HOST: z.string().min(1).default("0.0.0.0"),
  LOG_LEVEL: z.enum(LOG_LEVELS).default("info"),
  DATABASE_PATH: z.string().min(1).default("./data/loveseattv.db"),
});

function isVariable(name: unknown): name is keyof typeof EXPECTATIONS {
  return typeof name === "string" && name in EXPECTATIONS;
}

export function parseConfig(env: Record<string, string | undefined>): ConfigResult {
  const parsed = schema.safeParse(env);
  if (parsed.success) {
    const { PORT, HOST, LOG_LEVEL, DATABASE_PATH } = parsed.data;
    return {
      ok: true,
      config: { port: PORT, host: HOST, logLevel: LOG_LEVEL, databasePath: DATABASE_PATH },
    };
  }
  const bad = new Set<keyof typeof EXPECTATIONS>();
  for (const issue of parsed.error.issues) {
    const name = issue.path[0];
    if (isVariable(name)) bad.add(name);
  }
  return { ok: false, problems: [...bad].map((name) => `${name} ${EXPECTATIONS[name]}`) };
}
