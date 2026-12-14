import { describe, expect, it } from "vitest";
import { setupApp } from "../routes/support.ts";

async function expectUnauthorized(response: Response) {
  expect(response.status).toBe(401);
  expect(response.headers.get("www-authenticate")).toBe("Bearer");
  expect(response.headers.get("content-type")).toContain("application/problem+json");
  const body = (await response.json()) as { type: string };
  expect(body.type).toMatch(/api-problems\.md#unauthorized$/);
}

describe("bearer middleware", () => {
  const path = "/api/v1/devices/current";

  it("answers every bad credential with the same 401", async () => {
    const { app, pair, authed } = setupApp();
    const { token } = await pair();
    const unknown = `lstv_${"A".repeat(43)}`;
    const headers: (string | undefined)[] = [undefined, "Basic abc", "Bearer", `Bearer ${unknown}`];
    for (const header of headers) {
      await expectUnauthorized(
        await app.request(path, header === undefined ? {} : { headers: { Authorization: header } }),
      );
    }
    await authed(path, token, "DELETE");
    await expectUnauthorized(await authed(path, token));
  });

  it("accepts more than one space after the scheme (RFC 6750: 1*SP)", async () => {
    const { app, pair } = setupApp();
    const { token } = await pair();
    const response = await app.request(path, { headers: { Authorization: `Bearer  ${token}` } });
    expect(response.status).toBe(200);
  });

  it("accepts a lower-case scheme", async () => {
    const { app, pair } = setupApp();
    const { token } = await pair();
    const response = await app.request(path, { headers: { Authorization: `bearer ${token}` } });
    expect(response.status).toBe(200);
  });

  it("runs before the not-found handler and before validation", async () => {
    const { app } = setupApp();
    await expectUnauthorized(await app.request("/api/v1/nope"));
    await expectUnauthorized(
      await app.request(path, {
        method: "DELETE",
        body: "{",
        headers: { "Content-Type": "application/json" },
      }),
    );
  });

  it("leaves /health and /openapi.json open", async () => {
    const { app } = setupApp();
    expect((await app.request("/health")).status).toBe(200);
    expect((await app.request("/openapi.json")).status).toBe(200);
  });
});
