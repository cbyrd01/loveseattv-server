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
