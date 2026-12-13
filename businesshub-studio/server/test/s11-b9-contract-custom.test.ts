import { describe, expect, it } from "vitest";
import { customTestRequestSchema } from "../src/contracts.js";

const request = { configRef: "cfg_1-ABC", revision: 1, confirmed: true };

describe("S11-B9 custom test request contract", () => {
  it("accepts confirmed requests with or without a model", () => {
    expect(customTestRequestSchema.parse(request)).toEqual(request);
    expect(customTestRequestSchema.parse({ ...request, revision: Number.MAX_SAFE_INTEGER, model: " Vendor/Model " }))
      .toEqual({ ...request, revision: Number.MAX_SAFE_INTEGER, model: "Vendor/Model" });
  });

  it.each([undefined, false, "true", 1, null])("rejects confirmation %s", confirmed => {
    expect(customTestRequestSchema.safeParse({ ...request, confirmed }).success).toBe(false);
  });

  it("rejects missing confirmation", () => {
    const { confirmed: _confirmed, ...missing } = request;
    expect(customTestRequestSchema.safeParse(missing).success).toBe(false);
  });

  it.each(["", "a/b", "a b", 1, null])("rejects invalid configRef %s", configRef => {
    expect(customTestRequestSchema.safeParse({ ...request, configRef }).success).toBe(false);
  });

  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, "1", null])("rejects invalid revision %s", revision => {
    expect(customTestRequestSchema.safeParse({ ...request, revision }).success).toBe(false);
  });

  it.each(["", "   ", "bad?model", "bad..model", "bad\nmodel", "x".repeat(201), 1, null])("rejects invalid model %s", model => {
      expect(customTestRequestSchema.safeParse({ ...request, model }).success).toBe(false);
    });

  it.each([{ prompt: "arbitrary" }, { reasoningEffort: "low" }, { extra: true }])("rejects extra fields %o", extra => {
      expect(customTestRequestSchema.safeParse({ ...request, ...extra }).success).toBe(false);
    });

  it.each([null, [], "request"])("rejects non-object input %s", value => {
    expect(customTestRequestSchema.safeParse(value).success).toBe(false);
  });
});
