import { describe, expect, it } from "vitest";
import { setupApp } from "./support.ts";

const MISSING = "00000000-0000-4000-8000-000000000000";
type Group = { id: string; name: string; avatar: unknown; memberIds: string[] };

async function setup() {
  const ctx = setupApp();
  const { token } = await ctx.pair();
  const profile = async (name: string) =>
    (
      (await (await ctx.authed("/api/v1/profiles", token, "POST", { name })).json()) as {
        id: string;
      }
    ).id;
  const groups = async () =>
    ((await (await ctx.authed("/api/v1/watch-groups", token)).json()) as { watchGroups: Group[] })
      .watchGroups;
  const patch = (id: string, body: unknown) =>
    ctx.authed(`/api/v1/watch-groups/${id}`, token, "PATCH", body);
  return { ...ctx, token, profile, groups, patch };
}

describe("watch-group routes", () => {
  it("accepts ids in upper case, as Swift's UUID writes them", async () => {
    const { groups, profile, patch } = await setup();
    const a = await profile("Ana");
    const id = (await groups())[0]?.id ?? "";
    const response = await patch(id.toUpperCase(), { memberIds: [a.toUpperCase()] });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id, memberIds: [a] });
  });

  it("treats ids that differ only in case as the same profile", async () => {
    const { groups, profile, patch } = await setup();
    const a = await profile("Ana");
    const id = (await groups())[0]?.id ?? "";
    const response = await patch(id, { memberIds: [a, a.toUpperCase()] });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { errors: { pointer: string; detail: string }[] };
    expect(body.errors).toEqual([{ pointer: "/memberIds", detail: "must not repeat a profile" }]);
  });

  it("lists Together with no members, then both profiles that joined it", async () => {
    const { groups, profile, clock } = await setup();
    expect(await groups()).toEqual([
      {
        id: expect.any(String),
        name: "Together",
        avatar: { kind: "color", color: "velvet" },
        memberIds: [],
      },
    ]);
    const a = await profile("Ana");
    clock.now = new Date(clock.now.getTime() + 1000); // lists order by createdAt, then id
    const b = await profile("Bea");
    expect((await groups())[0]?.memberIds).toEqual([a, b]);
  });

  it("rejects a repeated member with the detail 'must not repeat a profile'", async () => {
    const { groups, profile, patch } = await setup();
    const a = await profile("Ana");
    const id = (await groups())[0]?.id ?? "";
    const response = await patch(id, { memberIds: [a, a] });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { errors: { pointer: string; detail: string }[] };
    expect(body.errors).toEqual([{ pointer: "/memberIds", detail: "must not repeat a profile" }]);
  });

  it("rejects more than 12 members", async () => {
    const { groups, patch } = await setup();
    const id = (await groups())[0]?.id ?? "";
    const ids = Array.from(
      { length: 13 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    const response = await patch(id, { memberIds: ids });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { errors: { pointer: string }[] };
    expect(body.errors.map((e) => e.pointer)).toEqual(["/memberIds"]);
  });

  it("points at the unknown member", async () => {
    const { groups, profile, patch } = await setup();
    const a = await profile("Ana");
    const id = (await groups())[0]?.id ?? "";
    const response = await patch(id, { memberIds: [a, MISSING] });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { errors: unknown }).errors).toEqual([
      { pointer: "/memberIds/1", detail: "no such profile" },
    ]);
  });

  it.each(["   ", "\u200b"])("rejects the name %j", async (name) => {
    const { groups, patch } = await setup();
    const id = (await groups())[0]?.id ?? "";
    expect((await patch(id, { name })).status).toBe(400);
  });

  it("empties the group with memberIds []", async () => {
    const { groups, profile, patch } = await setup();
    await profile("Ana");
    const id = (await groups())[0]?.id ?? "";
    const response = await patch(id, { memberIds: [] });
    expect(response.status).toBe(200);
    expect(((await response.json()) as Group).memberIds).toEqual([]);
  });

  it("renames and re-colours a group", async () => {
    const { groups, patch } = await setup();
    const id = (await groups())[0]?.id ?? "";
    const response = await patch(id, { name: "Family", avatar: { kind: "color", color: "sky" } });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      name: "Family",
      avatar: { kind: "color", color: "sky" },
    });
  });

  it("rejects an empty PATCH body and answers an unknown group with 404", async () => {
    const { groups, patch } = await setup();
    const id = (await groups())[0]?.id ?? "";
    expect((await patch(id, {})).status).toBe(400);
    const response = await patch(MISSING, { name: "x" });
    expect(response.status).toBe(404);
    expect(
      ((await response.json()) as { type: string }).type.endsWith("#watch-group-not-found"),
    ).toBe(true);
  });

  it("answers 401 without a token, before path validation", async () => {
    const { app } = await setup();
    for (const [method, path] of [
      ["GET", "/api/v1/watch-groups"],
      ["PATCH", "/api/v1/watch-groups/not-a-uuid"],
      ["PATCH", `/api/v1/watch-groups/${MISSING}`],
    ] as const) {
      const response = await app.request(path, { method });
      expect(response.status, `${method} ${path}`).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe("Bearer");
    }
  });

  it("logs the group id and never the name", async () => {
    const { groups, patch, sink } = await setup();
    const id = (await groups())[0]?.id ?? "";
    await patch(id, { name: "Secretname" });
    expect(sink.text()).toContain("watch group updated");
    expect(sink.text()).toContain(id);
    expect(sink.text()).not.toContain("Secretname");
  });
});
