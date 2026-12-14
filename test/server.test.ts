import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../src/db.ts";
import { createLogger } from "../src/logger.ts";
import { startServer } from "../src/server.ts";

const silent = new Writable({
  write(_chunk, _encoding, callback) {
    callback();
  },
});

async function start() {
  const database = openDatabase(":memory:");
  const server = await startServer({
    config: { port: 0, host: "127.0.0.1", logLevel: "silent", databasePath: ":memory:" },
    logger: createLogger("info", silent),
    database,
    version: "0.1.0",
  });
  return { database, server };
}

describe("startServer", () => {
  it("serves /health on the bound port", async () => {
    const { server } = await start();
    try {
      const response = await fetch(`http://127.0.0.1:${server.port}/health`);
      expect(response.status).toBe(200);
    } finally {
      await server.close();
    }
  });

  it("stops listening and closes the database on close", async () => {
    const { database, server } = await start();
    const { port } = server;
    await server.close();
    await expect(fetch(`http://127.0.0.1:${port}/health`)).rejects.toThrow();
    expect(database.ping()).toBe(false);
  });

  it("can be closed twice", async () => {
    const { server } = await start();
    await server.close();
    await expect(server.close()).resolves.toBeUndefined();
  });
});
