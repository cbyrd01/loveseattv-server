import { describe, expect, it } from "vitest";
import { problem } from "../src/problem.ts";
import { PROBLEM_TYPES, problemType } from "../src/problems.ts";

describe("problem", () => {
  it("builds a typed problem with headers", async () => {
    const response = problem(401, "Unauthorized", {
      type: "unauthorized",
      headers: { "WWW-Authenticate": "Bearer" },
    });
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(await response.json()).toEqual({
      type: "https://github.com/cbyrd01/loveseattv-server/blob/main/docs/api-problems.md#unauthorized",
      title: "Unauthorized",
      status: 401,
    });
  });

  it("defaults to about:blank without detail or errors", async () => {
    const body = await problem(404, "Not Found").json();
    expect(body).toEqual({ type: "about:blank", title: "Not Found", status: 404 });
  });

  it("carries detail and errors", async () => {
    const errors = [{ pointer: "/a", detail: "Required" }];
    const body = await problem(400, "Bad Request", { detail: "why", errors }).json();
    expect(body).toMatchObject({ detail: "why", errors });
  });

  it("maps each name to its anchor", () => {
    for (const name of PROBLEM_TYPES) {
      expect(problemType(name)).toMatch(new RegExp(`api-problems\\.md#${name}$`));
    }
  });
});
