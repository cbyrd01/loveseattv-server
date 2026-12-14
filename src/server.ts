import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import type { Config } from "./config.ts";
import type { Database } from "./db.ts";
import type { Logger } from "./logger.ts";

export type RunningServer = { port: number; close(): Promise<void> };

export type ServerOptions = {
  config: Config;
  logger: Logger;
  database: Database;
  version: string;
  /** Milliseconds `close()` waits for open connections before dropping them. Default 8000. */
  shutdownTimeoutMs?: number | undefined;
  /** Registers extra routes on the app before it starts serving. */
  configureApp?: ((app: ReturnType<typeof createApp>) => void) | undefined;
};

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 8000;

export function startServer(options: ServerOptions): Promise<RunningServer> {
  const { config, logger, database, version } = options;
  const shutdownTimeoutMs = options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS;
  const app = createApp({ logger, ping: () => database.ping(), version });
  options.configureApp?.(app);

  return new Promise((resolve, reject) => {
    const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
      server.off("error", reject);
      let closing: Promise<void> | undefined;
      // Stops accepting and waits for open requests until the deadline, then drops the rest and
      // closes the database. Safe to call twice.
      const close = () => {
        closing ??= new Promise<void>((done, fail) => {
          const deadline = setTimeout(() => {
            // ServerType also covers HTTP/2 servers, which have no such method; this one is HTTP/1.
            if ("closeAllConnections" in server) server.closeAllConnections();
          }, shutdownTimeoutMs);
          server.close((error) => {
            clearTimeout(deadline);
            try {
              database.close();
            } catch (closeError) {
              fail(closeError);
              return;
            }
            if (error) fail(error);
            else done();
          });
        });
        return closing;
      };
      resolve({ port: info.port, close });
    });
    server.once("error", reject);
  });
}
