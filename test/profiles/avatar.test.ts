import { describe, expect, it } from "vitest";
import {
  AvatarSchema,
  type Color,
  FALLBACK_AVATAR,
  PALETTE,
  readAvatar,
  storeAvatar,
} from "../../src/profiles/avatar.ts";

describe("avatar", () => {
  it("reads a stored color avatar", () => {
    expect(readAvatar('{"kind":"color","color":"teal"}')).toEqual({ kind: "color", color: "teal" });
  });

  it.each(["nope", '{"kind":"image"}', '{"kind":"color","color":"red"}', '{"kind":"color"}'])(
    "reads %s as undefined",
    (stored) => {
      expect(readAvatar(stored)).toBeUndefined();
    },
  );

  it("round-trips through storeAvatar", () => {
    const avatar = { kind: "color", color: "plum" } as const;
    expect(readAvatar(storeAvatar(avatar))).toEqual(avatar);
  });

  it("lists the ten palette tokens in order", () => {
    expect(PALETTE).toEqual([
      "velvet",
      "coral",
      "marigold",
      "olive",
      "sage",
      "teal",
      "sky",
      "indigo",
      "plum",
      "slate",
    ]);
  });

  it("falls back to slate", () => {
    const slate: Color = "slate";
    expect(FALLBACK_AVATAR).toEqual({ kind: "color", color: slate });
    expect(AvatarSchema.safeParse(FALLBACK_AVATAR).success).toBe(true);
  });
});
