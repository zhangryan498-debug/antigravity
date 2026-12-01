import { describe, expect, it } from "vitest";
import { readShopifyConfig } from "../src/modules/shopify/credentials.js";

describe("Shopify runtime configuration (synthetic environment only)", () => {
  it("defaults to disabled real Shopify, without an implicit encryption key", () => {
    expect(readShopifyConfig({})).toEqual({ realShopifyEnabled: false, tokenEncryptionKeys: undefined });
    expect(readShopifyConfig({ SHOPIFY_REAL_ENABLED: "false" }).realShopifyEnabled).toBe(false);
  });
  it("accepts explicitly supplied legacy configuration as version 1", () => {
    expect(readShopifyConfig({ SHOPIFY_REAL_ENABLED: "true", SHOPIFY_TOKEN_SECRET: "synthetic-key" })).toEqual({
      realShopifyEnabled: true, tokenEncryptionKeys: { activeVersion: "1", keys: { "1": "synthetic-key" } },
    });
  });
  it("loads a versioned key map and active version without rotating stored data", () => {
    expect(readShopifyConfig({ SHOPIFY_REAL_ENABLED: "true", SHOPIFY_TOKEN_KEYS: '{"1":"synthetic-old","2":"synthetic-new"}', SHOPIFY_TOKEN_KEY_VERSION: "2" })).toEqual({
      realShopifyEnabled: true, tokenEncryptionKeys: { activeVersion: "2", keys: { "1": "synthetic-old", "2": "synthetic-new" } },
    });
  });
  it("rejects malformed, ambiguous, blank and missing-active-key configurations without echoing supplied values", () => {
    const badEnvironments = [
      { SHOPIFY_REAL_ENABLED: "yes" },
      { SHOPIFY_TOKEN_SECRET: "  " },
      { SHOPIFY_TOKEN_KEYS: "synthetic-not-json" },
      { SHOPIFY_TOKEN_KEYS: "null" },
      { SHOPIFY_TOKEN_KEYS: "[]" },
      { SHOPIFY_TOKEN_KEYS: '{"1":123}' },
      { SHOPIFY_TOKEN_KEYS: '{"1":""}' },
      { SHOPIFY_TOKEN_KEYS: '{"1":"synthetic-key"}', SHOPIFY_TOKEN_KEY_VERSION: "2" },
      { SHOPIFY_TOKEN_KEYS: '{"1":"synthetic-key"}', SHOPIFY_TOKEN_SECRET: "synthetic-key" },
    ];
    for (const env of badEnvironments) {
      let error: unknown;
      try { readShopifyConfig(env); } catch (caught) { error = caught; }
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).not.toContain("synthetic");
    }
  });
});
