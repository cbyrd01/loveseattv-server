export const PROBLEM_TYPES = [
  "validation-failed",
  "invalid-code",
  "expired-code",
  "too-many-attempts",
  "unauthorized",
  "profile-not-found",
  "watch-group-not-found",
  "too-many-profiles",
] as const;

export type ProblemName = (typeof PROBLEM_TYPES)[number];

const BASE = "https://github.com/cbyrd01/loveseattv-server/blob/main/docs/api-problems.md";

export function problemType(name: ProblemName): string {
  return `${BASE}#${name}`;
}
