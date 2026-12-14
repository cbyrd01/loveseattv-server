import { type DestinationStream, type Logger as PinoLogger, pino } from "pino";
import type { LogLevel } from "./config.ts";

export type Logger = PinoLogger;

// Removed from every line, so a secret passed to the logger by mistake never reaches the output.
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
