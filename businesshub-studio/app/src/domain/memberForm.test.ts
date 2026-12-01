import { describe, expect, it } from "vitest";
import {
  buildMemberUpsertInput,
  MEMBER_PASSWORD_MIN_LENGTH,
  MEMBER_PASSWORD_TOO_SHORT,
} from "./memberForm";

describe("U-02 buildMemberUpsertInput", () => {
  it("omits password entirely when the field is empty", () => {
    const res = buildMemberUpsertInput({
      email: " editor@brand.example ",
      role: "editor",
      password: "",
    });
    expect(res).toEqual({
      ok: true,
      input: { email: "editor@brand.example", role: "editor" },
    });
    if (res.ok) expect("password" in res.input).toBe(false);
  });

  it("blocks a non-empty password shorter than the server minimum", () => {
    const res = buildMemberUpsertInput({
      email: "editor@brand.example",
      role: "editor",
      password: "a".repeat(MEMBER_PASSWORD_MIN_LENGTH - 1),
    });
    expect(res).toEqual({
      ok: false,
      field: "password",
      error: MEMBER_PASSWORD_TOO_SHORT,
    });
  });

  it("sends the password unchanged when it meets the minimum", () => {
    const pw = " ".repeat(2) + "b".repeat(MEMBER_PASSWORD_MIN_LENGTH);
    const res = buildMemberUpsertInput({
      email: "editor@brand.example",
      role: "viewer",
      password: pw,
    });
    expect(res).toEqual({
      ok: true,
      input: { email: "editor@brand.example", role: "viewer", password: pw },
    });
  });

  it("rejects a blank email", () => {
    const res = buildMemberUpsertInput({
      email: "   ",
      role: "editor",
      password: "",
    });
    expect(res.ok).toBe(false);
  });
});
