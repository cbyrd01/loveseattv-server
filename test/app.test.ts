import { createRoute, z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { createLogger } from "../src/logger.ts";
import { logSink, testDatabase } from "./helpers.ts";

function setup() {
  const sink = logSink();
  const app = createApp({
    logger: createLogger("info", sink.stream),
    ping: () => true,
    version: "0.1.0",
    orm: testDatabase().orm,
  });
  return { app, text: sink.text, lines: sink.lines };
}

describe("createApp", () => {
  it("answers an unknown path with a 404 problem", async () => {
    const { app } = setup();
    const response = await app.request("/nope");
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.json()).toEqual({ type: "about:blank", title: "Not Found", status: 404 });
  });

  it("answers a thrown error with a 500 problem and logs it", async () => {
    const { app, text, lines } = setup();
    app.get("/boom", () => {
      throw new Error("secret detail");
    });
    const response = await app.request("/boom");
    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.json()).toEqual({
      type: "about:blank",
      title: "Internal Server Error",
      status: 500,
    });
    const errors = lines().filter((line) => line.level === 50);
    expect(errors).toHaveLength(1);
    expect(errors[0].err.message).toBe("secret detail");
    expect(text()).toContain("secret detail");
  });

  it("logs one request line without headers", async () => {
    const { app, text, lines } = setup();
    await app.request("/health?token=zzz", {
      headers: { Authorization: "Bearer abc", Cookie: "a=b" },
    });
    const requests = lines().filter((line) => line.msg === "request");
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ method: "GET", path: "/health", status: 200 });
    expect(typeof requests[0].durationMs).toBe("number");
    expect(text()).not.toContain("abc");
    expect(text()).not.toContain("a=b");
    expect(text()).not.toContain("zzz");
  });

  it("answers a Zod failure with a validation-failed problem and JSON Pointers", async () => {
    const { app } = setup();
    app.openapi(
      createRoute({
        method: "post",
        path: "/test/echo",
        request: {
          body: {
            content: {
              "application/json": {
                schema: z.object({ a: z.object({ "b/c": z.string() }) }),
              },
            },
          },
        },
        responses: { 200: { description: "ok" } },
      }),
      (c) => c.body(null, 200),
    );
    const response = await app.request("/test/echo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ a: { "b/c": 1 } }),
    });
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    const body = (await response.json()) as { type: string; errors: { pointer: string }[] };
    expect(body.type).toMatch(/api-problems\.md#validation-failed$/);
    expect(body.errors[0]?.pointer).toBe("/a/b~1c");
  });

  it("answers a malformed JSON body with a 400 problem", async () => {
    const { app } = setup();
    app.openapi(
      createRoute({
        method: "post",
        path: "/test/echo",
        request: {
          body: { content: { "application/json": { schema: z.object({ a: z.string() }) } } },
        },
        responses: { 200: { description: "ok" } },
      }),
      (c) => c.body(null, 200),
    );
    const response = await app.request("/test/echo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"a":',
    });
    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.json()).toEqual({
      type: expect.stringMatching(/api-problems\.md#validation-failed$/),
      title: "Bad Request",
      status: 400,
      errors: [{ pointer: "", detail: "The body is not valid JSON." }],
    });
  });

  it("answers an HTTPException with its own status", async () => {
    const { app } = setup();
    app.get("/forbidden", () => {
      throw new HTTPException(403);
    });
    const response = await app.request("/forbidden");
    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.json()).toEqual({ type: "about:blank", title: "Forbidden", status: 403 });
  });
});
