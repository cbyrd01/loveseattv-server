import { type DestinationStream, type Logger as PinoLogger, pino } from "pino";
import type { LogLevel } from "./config.ts";

export type Logger = PinoLogger;

// Removed from every line: these keys at the top level or one level deep, and the request's
// auth headers. Deeper keys, other names and secrets inside messages are not covered, so code
// that logs an object holding a credential adds its path here.
const REDACTED_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "*.token",
  "*.apiKey",
  "*.password",
  "token",
  "apiKey",
  "password",
];

export function createLogger(level: LogLevel, destination?: DestinationStream): Logger {
  return pino(
    { level, redact: { paths: REDACTED_PATHS, remove: true } },
    destination ?? pino.destination(1),
  );
}
