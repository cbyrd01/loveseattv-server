import type { Context } from "hono";
import type { ZodError } from "zod";
import { problem } from "./problem.ts";

// RFC 6901: "~" becomes "~0" and "/" becomes "~1"; an empty path is the whole document.
function jsonPointer(path: readonly PropertyKey[]): string {
  return path
    .map((part) => `/${String(part).replaceAll("~", "~0").replaceAll("/", "~1")}`)
    .join("");
}

export function validationHook(
  result: { success: true } | { success: false; error: ZodError },
  _c: Context,
): Response | undefined {
  if (result.success) return undefined;
  const errors = result.error.issues.map((issue) => ({
    pointer: jsonPointer(issue.path),
    detail: issue.message,
  }));
  return problem(400, "Bad Request", { type: "validation-failed", errors });
}
