import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { decryptCredential, encryptCredential } from "../src/modules/shopify/connector.js";

const firstSecret = "synthetic-first-key-for-gate-tests-only";
const secondSecret = "synthetic-second-key-for-gate-tests-only";
const keys = { activeVersion: "2", keys: { "1": firstSecret, "2": secondSecret } };
const syntheticToken = "synthetic-shopify-token-never-sent";

function legacyCiphertext(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(secret).digest(), iv);
  const data = Buffer.concat([cipher.update(syntheticToken, "utf8"), cipher.final()]);
  return `v1:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${data.toString("hex")}`;
}

describe("M1 U-03 explicit and versioned Shopify keys", () => {
  const cleanups: Array<() => Promise<void>> = [];
  // This worker must never use the machine's encryption key on baseline source.
  beforeEach(() => { process.env.SHOPIFY_TOKEN_SECRET = ""; });
  afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });

  it("never encrypts or decrypts with an implicit source-code key", () => {
    expect(() => encryptCredential(syntheticToken)).toThrow();
    expect(() => decryptCredential(legacyCiphertext(firstSecret))).toThrow();
    expect(() => encryptCredential(syntheticToken, "   ")).toThrow();
  });
  it("writes an active key version and reads previous versions only with explicit retained keys", () => {
    expect(encryptCredential(syntheticToken, firstSecret)).toMatch(/^v2:1:/);
    const ciphertext = encryptCredential(syntheticToken, keys);
    expect(ciphertext).toMatch(/^v2:2:/);
    expect(ciphertext).not.toContain(syntheticToken);
    expect(decryptCredential(ciphertext, keys)).toBe(syntheticToken);
    const first = encryptCredential(syntheticToken, { activeVersion: "1", keys: { "1": firstSecret } });
    expect(decryptCredential(first, keys)).toBe(syntheticToken);
    const rollback = { ...keys, activeVersion: "1" };
    expect(decryptCredential(ciphertext, rollback)).toBe(syntheticToken);
    expect(encryptCredential(syntheticToken, rollback)).toMatch(/^v2:1:/);
    expect(() => decryptCredential(first, { activeVersion: "2", keys: { "2": secondSecret } })).toThrow();
    expect(() => decryptCredential(ciphertext.replace("v2:2:", "v2:1:"), keys)).toThrow();
    expect(() => decryptCredential(ciphertext.slice(0, -2), keys)).toThrow();
    expect(() => encryptCredential(syntheticToken, { activeVersion: "missing", keys: {} })).toThrow();
  });
  it("reads legacy v1 only with an explicit version-1 secret, with no automatic migration", () => {
    const legacy = legacyCiphertext(firstSecret);
    expect(decryptCredential(legacy, firstSecret)).toBe(syntheticToken);
    expect(encryptCredential(syntheticToken, firstSecret)).toMatch(/^v2:1:/);
    expect(decryptCredential(legacy, keys)).toBe(syntheticToken);
    expect(() => decryptCredential(legacy, { activeVersion: "2", keys: { "2": secondSecret } })).toThrow();
    expect(() => decryptCredential(legacy, secondSecret)).toThrow();
  });

  async function start(extras: Partial<Parameters<typeof createBusinessHubServer>[0]> & {
    realShopifyEnabled?: boolean;
    tokenEncryptionKeys?: typeof keys;
  } = {}) {
    const repo = new SqliteRepository(":memory:");
    cleanups.push(() => repo.close());
    const account = await repo.registerUserWithTenant({ email: "keys@example.test", password: "Synthetic123!", displayName: "Keys", tenantName: "Keys" });
    const token = await repo.createSession(account.user.id, account.tenant.id);
    let outboundCalls = 0;
    const server = createBusinessHubServer({
      repo, appEnv: "development", corsOrigins: ["http://127.0.0.1"], providerConfig: {},
      fetchImpl: async () => { outboundCalls++; throw new Error("No network allowed"); }, ...extras,
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    cleanups.push(() => new Promise<void>(resolve => server.close(() => resolve())));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const tenantId = account.tenant.id;
    return { repo, tenantId, outboundCalls: () => outboundCalls,
      request: (path: string, method: string, body: unknown) => fetch(`${base}/api/v1/tenants/${tenantId}${path}`, {
        method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
      }),
    };
  }

  it("production with real Shopify enabled refuses startup without a key; disabled Shopify still starts", async () => {
    const repo = new SqliteRepository(":memory:");
    cleanups.push(() => repo.close());
    const options = { repo, appEnv: "production" as const, corsOrigins: ["http://127.0.0.1"], realShopifyEnabled: true };
    expect(() => createBusinessHubServer(options)).toThrow(/SHOPIFY/);
    const disabled = await start({ appEnv: "production", realShopifyEnabled: false });
    expect(disabled.outboundCalls()).toBe(0);
    const configured = await start({ appEnv: "production", realShopifyEnabled: true, tokenEncryptionKeys: keys });
    expect(configured.outboundCalls()).toBe(0);
  });
  it("the real entry point passes the production opt-in into the startup preflight", () => {
    const child = spawnSync(process.execPath, ["dist/index.js"], {
      env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, TEMP: process.env.TEMP,
        APP_ENV: "production", CORS_ORIGINS: "http://127.0.0.1", SHOPIFY_REAL_ENABLED: "true",
        SQLITE_PATH: ":memory:", PORT: "0", HOST: "127.0.0.1" },
      encoding: "utf8", timeout: 3000, windowsHide: true,
    });
    expect(child.stdout).not.toContain("listening");
    expect(child.error).toBeUndefined();
    expect(child.status).toBe(1);
    expect(child.stderr).toContain("SHOPIFY_CREDENTIAL_KEY_REQUIRED");
  });
  it("missing key rejects real and sandbox-labelled credentials without storing or auditing them", async () => {
    const harness = await start({ realShopifyEnabled: true });
    for (const sandboxMode of [false, true]) {
      const response = await harness.request("/shopify/connection", "PUT", { shopDomain: "fixture.myshopify.com", accessToken: syntheticToken, sandboxMode });
      expect(response.status).toBe(503);
      const text = await response.text();
      expect(JSON.parse(text).error.code).toBe("SHOPIFY_CREDENTIAL_KEY_REQUIRED");
      expect(text).not.toContain(syntheticToken);
      expect(await harness.repo.getShopifyConnection(harness.tenantId)).toBeNull();
      expect(await harness.repo.listAuditLogs(harness.tenantId)).toHaveLength(0);
    }
    expect(harness.outboundCalls()).toBe(0);
  });
  it("only explicit sandbox can operate without credentials or a key", async () => {
    const harness = await start();
    const implicit = await harness.request("/shopify/connection", "PUT", { shopDomain: "fixture.myshopify.com", accessToken: syntheticToken });
    expect(implicit.status).toBe(403);
    expect((await implicit.json()).error.code).toBe("REAL_SHOPIFY_DISABLED");
    const sandbox = await harness.request("/shopify/connection", "PUT", { shopDomain: "fixture.myshopify.com", sandboxMode: true });
    expect(sandbox.status).toBe(200);
    expect((await harness.request("/shopify/pull", "POST", {})).status).toBe(200);
    expect(harness.outboundCalls()).toBe(0);
  });
  it("configured key encrypts real connection secrets without returning plaintext or ciphertext", async () => {
    const harness = await start({ realShopifyEnabled: true, tokenEncryptionKeys: keys });
    const response = await harness.request("/shopify/connection", "PUT", { shopDomain: "fixture.myshopify.com", accessToken: syntheticToken, webhookSecret: "synthetic-webhook-value", sandboxMode: false });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain(syntheticToken);
    expect(text).not.toContain("synthetic-webhook-value");
    expect(text).not.toContain("encryptedToken");
    const stored = await harness.repo.getShopifyConnection(harness.tenantId);
    expect(stored!.encryptedToken).toMatch(/^v2:2:/);
    expect(decryptCredential(stored!.encryptedToken!, keys)).toBe(syntheticToken);
    expect(harness.outboundCalls()).toBe(0);
  });
  it("stored real connections cannot be used when disabled, or with a missing key", async () => {
    for (const realShopifyEnabled of [false, true]) {
      const harness = await start({ realShopifyEnabled });
      await harness.repo.saveShopifyConnection({ tenantId: harness.tenantId, shopDomain: "fixture.myshopify.com", encryptedToken: legacyCiphertext(firstSecret), maskedToken: "synthetic", sandboxMode: false });
      const before = await harness.repo.getWorkspace(harness.tenantId);
      for (const path of ["/shopify/pull", "/shopify/push"]) {
        const response = await harness.request(path, "POST", {});
        expect(response.status).toBe(realShopifyEnabled ? 503 : 403);
        expect((await response.json()).error.code).toBe(realShopifyEnabled ? "SHOPIFY_CREDENTIAL_KEY_REQUIRED" : "REAL_SHOPIFY_DISABLED");
      }
      expect(harness.outboundCalls()).toBe(0);
      expect(await harness.repo.getWorkspace(harness.tenantId)).toEqual(before);
    }
  });
});
