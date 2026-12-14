import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Writable } from "node:stream";
import { afterEach, beforeEach } from "vitest";
import { type Database, openDatabase } from "../src/db.ts";
import { createLogger, type Logger } from "../src/logger.ts";
import { applyMigrations } from "../src/migrations.ts";
import { createProfile, type Profile } from "../src/profiles/profiles.ts";

/** A stream that keeps what the logger writes, as text and as parsed JSON lines. */
export function logSink() {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  const text = () => chunks.join("");
  const lines = () =>
    text()
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line));
  return { stream, text, lines };
}

export function silentLogger(): Logger {
  return createLogger("info", logSink().stream);
}

/** A fresh temporary directory for each test, removed afterwards. */
export function useTempDir(prefix: string): () => string {
  let dir = "";
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return () => dir;
}

/** Runs `action` and returns what it threw, or undefined. */
export function thrownBy(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  return undefined;
}

/** An in-memory database with every migration applied. */
export function testDatabase(): Database {
  const database = openDatabase(":memory:");
  applyMigrations(database);
  return database;
}

/** A six-digit code that differs from `code`. */
export function wrongCode(code: string): string {
  return code === "000000" ? "000001" : "000000";
}

export const T0 = new Date("2026-12-14T10:00:00.000Z");

/** Creates a profile at `at` and returns it; throws when creation is refused. */
export function makeProfile(orm: Database["orm"], name: string, at: Date = T0): Profile {
  const result = createProfile(orm, at, name);
  if (!result.ok) {
    throw new Error(`expected ok, got ${result.reason}`);
  }
  return result.profile;
}
