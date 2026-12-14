import net from "node:net";
import { Writable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../src/db.ts";
import { createLogger } from "../src/logger.ts";
import { type ServerOptions, startServer } from "../src/server.ts";

const silent = new Writable({
  write(_chunk, _encoding, callback) {
    callback();
  },
});

async function start(shutdownTimeoutMs?: number, configureApp?: ServerOptions["configureApp"]) {
  const database = openDatabase(":memory:");
  const server = await startServer({
    config: { port: 0, host: "127.0.0.1", logLevel: "silent", databasePath: ":memory:" },
    logger: createLogger("info", silent),
    database,
    version: "0.1.0",
    shutdownTimeoutMs,
    configureApp,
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

  it("drops a connection that stays silent once the shutdown deadline passes", async () => {
    const { database, server } = await start(200);
    const socket = net.connect(server.port, "127.0.0.1");
    await new Promise((resolve) => socket.once("connect", resolve));
    socket.on("error", () => {});
    socket.write("GET /health HTTP/1.1\r\nHost: x\r\n");
    await sleep(50);
    const started = Date.now();
    await server.close();
    expect(Date.now() - started).toBeLessThan(2000);
    expect(database.ping()).toBe(false);
    socket.destroy();
  });

  it("lets a request in flight finish before close resolves", async () => {
    const { server } = await start(2000, (app) => {
      app.get("/slow", async (c) => {
        await sleep(300);
        return c.text("done");
      });
    });
    const socket = net.connect(server.port, "127.0.0.1");
    await new Promise((resolve) => socket.once("connect", resolve));
    let received = "";
    socket.on("data", (chunk) => {
      received += chunk.toString();
    });
    socket.write("GET /slow HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n");
    await sleep(50);
    await server.close();
    await new Promise((resolve) => (socket.closed ? resolve(null) : socket.once("close", resolve)));
    expect(received).toContain("200 OK");
    expect(received).toContain("done");
    socket.destroy();
  });
});
