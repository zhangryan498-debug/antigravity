import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export type CredentialKeys = { activeVersion: string; keys: Readonly<Record<string, string>> };
export type CredentialKeyInput = CredentialKeys | string;

export class ShopifyCredentialError extends Error {
  constructor(readonly code: string, message: string) { super(`${code}: ${message}`); }
}

const versionPattern = /^[A-Za-z0-9_-]{1,40}$/;

export function validateCredentialKeys(input?: CredentialKeyInput): CredentialKeys {
  if (input === undefined || (typeof input === "string" && !input.trim())) {
    throw new ShopifyCredentialError("SHOPIFY_CREDENTIAL_KEY_REQUIRED", "Configure an explicit Shopify credential encryption key");
  }
  const config = typeof input === "string" ? { activeVersion: "1", keys: { "1": input } } : input;
  if (!config || typeof config.activeVersion !== "string" || !versionPattern.test(config.activeVersion) || !config.keys || Array.isArray(config.keys) ||
      !Object.hasOwn(config.keys, config.activeVersion) ||
      Object.entries(config.keys).some(([version, secret]) => !versionPattern.test(version) || typeof secret !== "string" || !secret.trim())) {
    throw new ShopifyCredentialError("SHOPIFY_CREDENTIAL_KEY_INVALID", "Invalid Shopify key versions or missing active key");
  }
  return config;
}

function deriveKey(config: CredentialKeys, version: string): Buffer {
  if (!Object.hasOwn(config.keys, version)) {
    throw new ShopifyCredentialError("SHOPIFY_CREDENTIAL_KEY_UNAVAILABLE", "The stored credential requires an explicitly retained key version");
  }
  return createHash("sha256").update(config.keys[version].trim()).digest();
}

export function encryptCredential(plaintext: string, input?: CredentialKeyInput): string {
  const config = validateCredentialKeys(input);
  const version = config.activeVersion;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(config, version), iv);
  cipher.setAAD(Buffer.from(`businesshub-shopify:v2:${version}`));
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return `v2:${version}:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptCredential(ciphertext: string, input?: CredentialKeyInput): string {
  const config = validateCredentialKeys(input);
  const parts = ciphertext.split(":");
  // Legacy v1 is read-only, and always requires an explicit version-1 key.
  const legacy = parts.length === 4 && parts[0] === "v1";
  const [format, version, ivHex, tagHex, dataHex] = legacy ? ["v1", "1", ...parts.slice(1)] : parts;
  if ((!legacy && (format !== "v2" || parts.length !== 5)) || !versionPattern.test(version ?? "") ||
      !/^[a-f0-9]{24}$/.test(ivHex ?? "") || !/^[a-f0-9]{32}$/.test(tagHex ?? "") ||
      !/^(?:[a-f0-9]{2})*$/.test(dataHex ?? "!")) {
    throw new ShopifyCredentialError("SHOPIFY_CREDENTIAL_INVALID", "Invalid stored credential format");
  }
  const key = deriveKey(config, version);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
    if (!legacy) decipher.setAAD(Buffer.from(`businesshub-shopify:v2:${version}`));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
  } catch {
    throw new ShopifyCredentialError("SHOPIFY_CREDENTIAL_INVALID", "Stored credential could not be authenticated");
  }
}

/** Pure environment parsing: callers supply configuration; crypto never reads ambient secrets. */
export function readShopifyConfig(env: Record<string, string | undefined>): {
  realShopifyEnabled: boolean; tokenEncryptionKeys?: CredentialKeys;
} {
  if (env.SHOPIFY_REAL_ENABLED !== undefined && !["true", "false"].includes(env.SHOPIFY_REAL_ENABLED)) {
    throw new ShopifyCredentialError("SHOPIFY_CONFIGURATION_INVALID", "SHOPIFY_REAL_ENABLED must be true or false");
  }
  let keys: CredentialKeys | undefined;
  if (env.SHOPIFY_TOKEN_KEYS !== undefined) {
    if (env.SHOPIFY_TOKEN_SECRET !== undefined) {
      throw new ShopifyCredentialError("SHOPIFY_CREDENTIAL_KEY_INVALID", "Choose one explicit key configuration format");
    }
    try {
      const parsed: unknown = JSON.parse(env.SHOPIFY_TOKEN_KEYS);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      keys = validateCredentialKeys({ activeVersion: env.SHOPIFY_TOKEN_KEY_VERSION ?? "1", keys: parsed as Record<string, string> });
    } catch {
      throw new ShopifyCredentialError("SHOPIFY_CREDENTIAL_KEY_INVALID", "Invalid versioned Shopify key configuration");
    }
  } else if (env.SHOPIFY_TOKEN_SECRET !== undefined) {
    const activeVersion = env.SHOPIFY_TOKEN_KEY_VERSION ?? "1";
    keys = validateCredentialKeys({ activeVersion, keys: { [activeVersion]: env.SHOPIFY_TOKEN_SECRET } });
  }
  return { realShopifyEnabled: env.SHOPIFY_REAL_ENABLED === "true", tokenEncryptionKeys: keys };
}
