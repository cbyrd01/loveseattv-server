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
};

export function startServer(options: ServerOptions): Promise<RunningServer> {
  const { config, logger, database, version } = options;
  const app = createApp({ logger, ping: () => database.ping(), version });

  return new Promise((resolve, reject) => {
    const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
      server.off("error", reject);
      let closing: Promise<void> | undefined;
      // Stops accepting, waits for open requests, then closes the database. Safe to call twice.
      const close = () => {
        closing ??= new Promise<void>((done, fail) => {
          server.close((error) => {
            database.close();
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
