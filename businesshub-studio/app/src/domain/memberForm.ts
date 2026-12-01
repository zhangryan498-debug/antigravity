import type { Role } from "./cloudClient";

/** Mirrors the server rule for POST /memberships: z.string().min(8).optional(). */
export const MEMBER_PASSWORD_MIN_LENGTH = 8;

export const MEMBER_PASSWORD_TOO_SHORT = `初始密码至少 ${MEMBER_PASSWORD_MIN_LENGTH} 位`;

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
 * The password is optional: it is sent only when the field is non-empty, so an
 * existing member's password is never overwritten by a form default.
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
  if (form.password.length === 0) {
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
