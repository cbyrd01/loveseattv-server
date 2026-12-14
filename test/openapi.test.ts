import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { createApp } from "../src/app.ts";
import { createLogger } from "../src/logger.ts";

const silent = new Writable({
  write(_chunk, _encoding, callback) {
    callback();
  },
});

describe("GET /openapi.json", () => {
  it("serves the OpenAPI 3.1 document and matches the committed snapshot", async () => {
    const app = createApp({
      logger: createLogger("info", silent),
      ping: () => true,
      version: pkg.version,
    });
    const response = await app.request("/openapi.json");
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      openapi: string;
      paths: Record<string, { get: { responses: Record<string, unknown> } }>;
    };
    expect(body.openapi).toMatch(/^3\.1/);
    expect(Object.keys(body.paths["/health"]?.get.responses ?? {})).toEqual(["200", "503"]);
    await expect(`${JSON.stringify(body, null, 2)}\n`).toMatchFileSnapshot(
      "../openapi/openapi.json",
    );
  });
});
