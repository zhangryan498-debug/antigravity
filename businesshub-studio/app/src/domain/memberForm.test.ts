import { describe, expect, it } from "vitest";
import { CloudApiError } from "./cloudClient";
import {
  buildMemberUpsertInput,
  MEMBER_PASSWORD_MIN_LENGTH,
  MEMBER_PASSWORD_REQUIRED_PROMPT,
  MEMBER_PASSWORD_TOO_SHORT,
  memberPasswordErrorFromApi,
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

  it.each(["   ", "\t\n", " ".repeat(MEMBER_PASSWORD_MIN_LENGTH + 4)])(
    "treats a whitespace-only password (%j) as left out and does not send it",
    (pw) => {
      const res = buildMemberUpsertInput({
        email: "editor@brand.example",
        role: "editor",
        password: pw,
      });
      expect(res.ok).toBe(true);
      if (res.ok) expect("password" in res.input).toBe(false);
    },
  );

  it.each([1, MEMBER_PASSWORD_MIN_LENGTH - 1])(
    "blocks a %i-character password locally",
    (len) => {
      const res = buildMemberUpsertInput({
        email: "editor@brand.example",
        role: "editor",
        password: "a".repeat(len),
      });
      expect(res).toEqual({
        ok: false,
        field: "password",
        error: MEMBER_PASSWORD_TOO_SHORT,
      });
    },
  );

  it("sends a valid password exactly as typed (no trimming)", () => {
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

describe("U-02 memberPasswordErrorFromApi", () => {
  it("maps 422 MEMBER_PASSWORD_REQUIRED to the specific new-member prompt", () => {
    const err = new CloudApiError({
      statusCode: 422,
      code: "MEMBER_PASSWORD_REQUIRED",
      message: "server text",
    });
    expect(memberPasswordErrorFromApi(err)).toBe(
      MEMBER_PASSWORD_REQUIRED_PROMPT,
    );
  });

  it("leaves other errors (e.g. VALIDATION_FAILED, 403) to the generic banner", () => {
    for (const [statusCode, code] of [
      [422, "VALIDATION_FAILED"],
      [403, "PERMISSION_DENIED"],
    ] as const) {
      expect(
        memberPasswordErrorFromApi(
          new CloudApiError({ statusCode, code, message: "x" }),
        ),
      ).toBeNull();
    }
    expect(memberPasswordErrorFromApi(new Error("boom"))).toBeNull();
  });
});
