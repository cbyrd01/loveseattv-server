import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { createApp } from "../src/app.ts";
import { silentLogger, testDatabase } from "./helpers.ts";

describe("GET /openapi.json", () => {
  it("serves the OpenAPI 3.1 document and matches the committed snapshot", async () => {
    const app = createApp({
      logger: silentLogger(),
      ping: () => true,
      version: pkg.version,
      orm: testDatabase().orm,
    });
    const response = await app.request("/openapi.json");
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      openapi: string;
      paths: Record<
        string,
        Record<string, { security?: unknown; responses: Record<string, unknown> }>
      >;
      components: { securitySchemes: Record<string, unknown> };
    };
    expect(body.openapi).toMatch(/^3\.1/);
    expect(Object.keys(body.paths["/health"]?.["get"]?.responses ?? {})).toEqual(["200", "503"]);
    const bearer = [{ bearerAuth: [] }];
    expect(body.paths["/api/v1/pairing"]?.["post"]).toBeDefined();
    expect(body.paths["/api/v1/pairing"]?.["post"]?.security).toEqual([]);
    expect(body.paths["/api/v1/devices/current"]?.["get"]?.security).toEqual(bearer);
    expect(body.paths["/api/v1/devices/current"]?.["delete"]?.security).toEqual(bearer);
    for (const method of ["get", "delete"] as const) {
      const unauthorized = body.paths["/api/v1/devices/current"]?.[method]?.responses["401"] as {
        headers: Record<string, { schema: unknown }>;
      };
      expect(unauthorized.headers["WWW-Authenticate"]?.schema).toEqual({
        type: "string",
        enum: ["Bearer"],
      });
    }
    const codes = (path: string, method: string) =>
      Object.keys(body.paths[path]?.[method]?.responses ?? {});
    const operations = [
      ["/api/v1/profiles", "get", ["200", "401"]],
      ["/api/v1/profiles", "post", ["201", "400", "401", "409", "413"]],
      ["/api/v1/profiles/{id}", "patch", ["200", "400", "401", "404", "413"]],
      ["/api/v1/watch-groups", "get", ["200", "401"]],
      ["/api/v1/watch-groups/{id}", "patch", ["200", "400", "401", "404", "413"]],
    ] as const;
    for (const [path, method, expected] of operations) {
      expect(body.paths[path]?.[method]?.security, `${method} ${path}`).toEqual(bearer);
      expect(codes(path, method), `${method} ${path}`).toEqual(expected);
    }
    expect(body.components.securitySchemes["bearerAuth"]).toEqual({
      type: "http",
      scheme: "bearer",
    });
    await expect(`${JSON.stringify(body, null, 2)}\n`).toMatchFileSnapshot(
      "../openapi/openapi.json",
    );
  });
});
