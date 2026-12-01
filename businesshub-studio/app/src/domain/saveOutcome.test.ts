import { describe, expect, it } from "vitest";
import {
  attemptSave,
  SAVE_QUOTA_ERROR,
  SAVE_UNAVAILABLE_ERROR,
} from "./saveOutcome";

describe("U-11 attemptSave", () => {
  it("reports ok when the save does not throw", () => {
    let called = 0;
    expect(attemptSave(() => void called++)).toEqual({ ok: true });
    expect(called).toBe(1);
  });

  it("reports a quota failure instead of success", () => {
    const res = attemptSave(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(res).toEqual({ ok: false, error: SAVE_QUOTA_ERROR });
  });

  it("reports any other storage failure", () => {
    const res = attemptSave(() => {
      throw new Error("SecurityError: storage disabled");
    });
    expect(res).toEqual({ ok: false, error: SAVE_UNAVAILABLE_ERROR });
  });
});
