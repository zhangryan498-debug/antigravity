import { CloudApiError, type Role } from "./cloudClient";

/**
 * U-02 client rules for POST /api/v1/tenants/:tenantId/memberships.
 * Server contract (Backend Lead, final):
 * - new email + no password      -> 422 MEMBER_PASSWORD_REQUIRED, nothing created
 * - empty / <8 / all-whitespace  -> 422 VALIDATION_FAILED
 * - existing email               -> 200, membership updated, password never reset
 *   (there is no `passwordIgnored` flag; the UI must not depend on one)
 */
export const MEMBER_PASSWORD_MIN_LENGTH = 8;

export const MEMBER_PASSWORD_TOO_SHORT = `初始密码至少 ${MEMBER_PASSWORD_MIN_LENGTH} 位`;

/** Specific prompt for MEMBER_PASSWORD_REQUIRED ("a new member needs a password"). */
export const MEMBER_PASSWORD_REQUIRED_PROMPT =
  "新成员需要设置初始密码（至少 8 位）";

export type MemberUpsertInput = {
  email: string;
  role: Role;
  password?: string;
};

export type MemberFormResult =
  | { ok: true; input: MemberUpsertInput }
  | { ok: false; field: "email" | "password"; error: string };

/**
 * Builds the add/adjust-member request from raw form values.
 * A password that is empty after trim counts as "left out" and is dropped from
 * the request. A non-blank value is sent exactly as typed (never trimmed: that
 * would change the credential) and must be at least 8 characters.
 */
export function buildMemberUpsertInput(form: {
  email: string;
  role: Role;
  password: string;
}): MemberFormResult {
  const email = form.email.trim();
  if (!email) {
    return { ok: false, field: "email", error: "请填写成员邮箱" };
  }
  if (form.password.trim().length === 0) {
    return { ok: true, input: { email, role: form.role } };
  }
  if (form.password.length < MEMBER_PASSWORD_MIN_LENGTH) {
    return { ok: false, field: "password", error: MEMBER_PASSWORD_TOO_SHORT };
  }
  return {
    ok: true,
    input: { email, role: form.role, password: form.password },
  };
}

/**
 * Maps a failed membership save to an inline password-field error, or null
 * when the error is not about the password (caller shows the generic banner).
 */
export function memberPasswordErrorFromApi(err: unknown): string | null {
  if (err instanceof CloudApiError && err.code === "MEMBER_PASSWORD_REQUIRED") {
    return MEMBER_PASSWORD_REQUIRED_PROMPT;
  }
  return null;
}
