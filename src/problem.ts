import { z } from "@hono/zod-openapi";
import type { TypedResponse } from "hono";
import type { StatusCode } from "hono/utils/http-status";
import type { JSONParsed } from "hono/utils/types";
import { type ProblemName, problemType } from "./problems.ts";

export type ProblemOptions = {
  type?: ProblemName;
  detail?: string;
  errors?: { pointer: string; detail: string }[];
  headers?: Record<string, string>;
};

export function problem(status: number, title: string, options: ProblemOptions = {}): Response {
  const { type, detail, errors, headers } = options;
  const body = {
    type: type === undefined ? "about:blank" : problemType(type),
    title,
    status,
    ...(detail === undefined ? {} : { detail }),
    ...(errors === undefined ? {} : { errors }),
  };
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/problem+json" },
  });
}

export const ProblemSchema = z
  .object({
    type: z.string().meta({ format: "uri" }),
    title: z.string(),
    status: z.number().int(),
    detail: z.string().optional(),
    errors: z.array(z.object({ pointer: z.string(), detail: z.string() })).optional(),
  })
  .openapi("Problem");

/** The content of an error response in a route's `responses`. */
export const problemContent = { "application/problem+json": { schema: ProblemSchema } };

/**
 * `problem()` for a route handler whose `responses` declare `problemContent`. The route types
 * accept only a typed response for a declared media type, and `Response` carries no body type,
 * so this one cast states what `problem()` already builds.
 */
export function routeProblem<S extends StatusCode>(
  status: S,
  title: string,
  options: ProblemOptions = {},
): Response & TypedResponse<JSONParsed<z.infer<typeof ProblemSchema>>, S, "json"> {
  return problem(status, title, options) as Response &
    TypedResponse<JSONParsed<z.infer<typeof ProblemSchema>>, S, "json">;
}
