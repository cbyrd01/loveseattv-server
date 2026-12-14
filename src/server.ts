import { serve } from "@hono/node-server";
import type { Config } from "./config.ts";
import type { Database } from "./db.ts";

export type RunningServer = { port: number; close(): Promise<void> };

type ServerOptions = {
  app: { fetch: (request: Request) => Response | Promise<Response> };
  config: Pick<Config, "port" | "host">;
  database: Pick<Database, "close">;
  /** Milliseconds `close()` waits for open connections before dropping them. Default 8000. */
  shutdownTimeoutMs?: number | undefined;
};

type HttpServer = ReturnType<typeof serve>;

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 8000;

// Stops accepting, waits for open requests until the deadline, then drops the rest.
function closeHttp(server: HttpServer, timeoutMs: number): Promise<void> {
  return new Promise((done, fail) => {
    const deadline = setTimeout(() => {
      // ServerType also covers HTTP/2 servers, which have no such method; this one is HTTP/1.
      if ("closeAllConnections" in server) server.closeAllConnections();
    }, timeoutMs);
    server.close((error) => {
      clearTimeout(deadline);
      if (error) fail(error);
      else done();
    });
  });
}

export function startServer(options: ServerOptions): Promise<RunningServer> {
  const { app, config, database } = options;
  const timeoutMs = options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS;

  return new Promise((resolve, reject) => {
    const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
      server.off("error", reject);
      let closing: Promise<void> | undefined;
      // The database closes whether or not the HTTP server closed cleanly. Safe to call twice.
      const close = () => {
        closing ??= closeHttp(server, timeoutMs).finally(() => database.close());
        return closing;
      };
      resolve({ port: info.port, close });
    });
    server.once("error", reject);
  });
}
