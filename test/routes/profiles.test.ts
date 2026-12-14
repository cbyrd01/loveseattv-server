import { describe, expect, it } from "vitest";
import { setupApp } from "./support.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MISSING = "00000000-0000-4000-8000-000000000000";

async function setup() {
  const ctx = setupApp();
  const { token } = await ctx.pair();
  const create = (name: unknown) => ctx.authed("/api/v1/profiles", token, "POST", { name });
  const patch = (id: string, body: unknown) =>
    ctx.authed(`/api/v1/profiles/${id}`, token, "PATCH", body);
  return { ...ctx, token, create, patch };
}

describe("profile routes", () => {
  it("accepts an id in upper case, as Swift's UUID writes it", async () => {
    const { create, patch } = await setup();
    const { id } = (await (await create("Ana")).json()) as { id: string };
    const response = await patch(id.toUpperCase(), { name: "Bea" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id, name: "Bea" });
  });

  it("creates a trimmed profile with the first colour and lists it", async () => {
    const { create, authed, token, clock } = await setup();
    const response = await create("  Ana  ");
    expect(response.status).toBe(201);
    const body = (await response.json()) as { id: string };
    expect(body).toEqual({
      id: expect.stringMatching(UUID),
      name: "Ana",
      avatar: { kind: "color", color: "coral" },
      createdAt: clock.now.toISOString(),
    });
    const list = await authed("/api/v1/profiles", token);
    expect(list.status).toBe(200);
    expect(await list.json()).toEqual({ profiles: [body] });
  });

  it("answers the 13th profile with 409 too-many-profiles", async () => {
    const { create } = await setup();
    for (let i = 0; i < 12; i++) {
      expect((await create(`P${i}`)).status).toBe(201);
    }
    const response = await create("one more");
    expect(response.status).toBe(409);
    const body = (await response.json()) as { type: string };
    expect(body.type.endsWith("#too-many-profiles")).toBe(true);
  });

  it.each(["   ", "\u200b", ""])("rejects the name %j on POST and PATCH", async (name) => {
    const { create, patch } = await setup();
    expect((await create(name)).status).toBe(400);
    const id = ((await (await create("Ana")).json()) as { id: string }).id;
    expect((await patch(id, { name })).status).toBe(400);
  });

  it("updates the avatar", async () => {
    const { create, patch } = await setup();
    const id = ((await (await create("Ana")).json()) as { id: string }).id;
    const response = await patch(id, { avatar: { kind: "color", color: "plum" } });
    expect(response.status).toBe(200);
    expect(((await response.json()) as { avatar: unknown }).avatar).toEqual({
      kind: "color",
      color: "plum",
    });
  });

  it("rejects a colour outside the palette", async () => {
    const { create, patch } = await setup();
    const id = ((await (await create("Ana")).json()) as { id: string }).id;
    expect((await patch(id, { avatar: { kind: "color", color: "red" } })).status).toBe(400);
  });

  it.each([{}, { nickname: "x" }])('rejects the PATCH body %j with pointer ""', async (body) => {
    const { create, patch } = await setup();
    const id = ((await (await create("Ana")).json()) as { id: string }).id;
    const response = await patch(id, body);
    expect(response.status).toBe(400);
    const problem = (await response.json()) as { type: string; errors: { pointer: string }[] };
    expect(problem.type.endsWith("#validation-failed")).toBe(true);
    expect(problem.errors.map((e) => e.pointer)).toEqual([""]);
  });

  it("ignores unknown keys next to a valid one", async () => {
    const { create, patch } = await setup();
    const id = ((await (await create("Ana")).json()) as { id: string }).id;
    const response = await patch(id, { name: "Bea", nickname: "x" });
    expect(response.status).toBe(200);
    expect(((await response.json()) as { name: string }).name).toBe("Bea");
  });

  it("answers an unknown profile with 404 profile-not-found and a bad id with 400", async () => {
    const { patch } = await setup();
    const response = await patch(MISSING, { name: "Bea" });
    expect(response.status).toBe(404);
    expect(((await response.json()) as { type: string }).type.endsWith("#profile-not-found")).toBe(
      true,
    );
    expect((await patch("not-a-uuid", { name: "Bea" })).status).toBe(400);
  });

  it("answers 401 before path validation and on every route without a token", async () => {
    const { app } = await setup();
    const calls: [string, string][] = [
      ["GET", "/api/v1/profiles"],
      ["POST", "/api/v1/profiles"],
      ["GET", "/api/v1/profiles/not-a-uuid"],
      ["PATCH", "/api/v1/profiles/not-a-uuid"],
      ["PATCH", `/api/v1/profiles/${MISSING}`],
    ];
    for (const [method, path] of calls) {
      const response = await app.request(path, { method });
      expect(response.status, `${method} ${path}`).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe("Bearer");
    }
  });

  it("logs ids and never names", async () => {
    const { create, patch, sink } = await setup();
    const id = ((await (await create("Ana")).json()) as { id: string }).id;
    await patch(id, { name: "Bea" });
    const text = sink.text();
    expect(text).toContain("profile created");
    expect(text).toContain("profile updated");
    expect(text).toContain(id);
    expect(text).not.toContain("Ana");
    expect(text).not.toContain("Bea");
  });
});
