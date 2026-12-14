import { z } from "@hono/zod-openapi";

export const MAX_DEVICE_NAME = 64;

// Control, line and paragraph separators, and format characters except the
// zero-width joiner (U+200D), which emoji sequences need.
const FORBIDDEN = /[\p{Cc}\p{Zl}\p{Zp}]|(?!\u200D)\p{Cf}/u;

/** A device name: trimmed, NFC, 1 to 64 code points, no invisible or control characters. */
export const DeviceNameSchema = z
  .string()
  .normalize("NFC")
  .trim()
  .refine((value) => value.length > 0, { message: "must not be empty" })
  .refine((value) => [...value].length <= MAX_DEVICE_NAME, {
    message: `must be at most ${MAX_DEVICE_NAME} characters`,
  })
  .refine((value) => !FORBIDDEN.test(value), {
    message: "must not contain control or invisible formatting characters",
  });
