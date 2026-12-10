import { describe, expect, it } from "vitest";
import { readRateLimitConfig } from "../src/startup-config.js";

describe("M1 startup rate-limit overrides", () => {
  it("passes both non-production overrides independently", () => {
    expect(readRateLimitConfig({ RATE_LIMIT_PER_MINUTE: "6000", AUTH_RATE_LIMIT_PER_MINUTE: "1200" }, "development"))
      .toEqual({ rateLimitPerMinute: 6000, authRateLimitPerMinute: 1200 });
  });

  it.each(["1", String(Number.MAX_SAFE_INTEGER), " 42 "])("accepts a positive safe integer: %s", raw => {
    expect(readRateLimitConfig({ RATE_LIMIT_PER_MINUTE: raw, AUTH_RATE_LIMIT_PER_MINUTE: raw }, "development"))
      .toEqual({ rateLimitPerMinute: Number(raw), authRateLimitPerMinute: Number(raw) });
  });

  it.each([
    undefined, "", " ", "0", "-1", "1.5", "9007199254740990.5", "NaN", "Infinity",
    "600junk", "1e3", "0x10", "9007199254740992",
  ])("invalid/missing %s falls back without discarding the other override", raw => {
    expect(readRateLimitConfig({ RATE_LIMIT_PER_MINUTE: raw, AUTH_RATE_LIMIT_PER_MINUTE: "1200" }, "development"))
      .toEqual({ rateLimitPerMinute: undefined, authRateLimitPerMinute: 1200 });
    expect(readRateLimitConfig({ RATE_LIMIT_PER_MINUTE: "6000", AUTH_RATE_LIMIT_PER_MINUTE: raw }, "development"))
      .toEqual({ rateLimitPerMinute: 6000, authRateLimitPerMinute: undefined });
  });

  it("leaves both absent values to the server's existing defaults", () => {
    expect(readRateLimitConfig({}, "development"))
      .toEqual({ rateLimitPerMinute: undefined, authRateLimitPerMinute: undefined });
  });

  it("never supplies overrides for the production profile", () => {
    expect(readRateLimitConfig({ RATE_LIMIT_PER_MINUTE: "6000", AUTH_RATE_LIMIT_PER_MINUTE: "1200" }, "production"))
      .toEqual({});
  });
});
