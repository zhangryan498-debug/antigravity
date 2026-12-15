// Sweep #11 S11-F1: private custom endpoint settings - copy, client validation and
// in-memory config state. Strictly offline: this module never touches browser storage
// or the network. Client checks mirror the S11-B1 contract (server/src/contracts.ts,
// server/src/modules/ai/custom.ts @ 37e81aeb); the server stays authoritative.

import { z } from "zod";

/**
 * Every user-visible string S11-F1 adds. Each literal is copied byte-for-byte from the
 * accepted S11-C1 spec (d168fc37:businesshub-studio/docs/copy/sweep11-custom-endpoint.md);
 * `<token>` placeholders are substituted at runtime with fillTemplate.
 */
export const CUSTOM_ENDPOINT_COPY = {
  optIn: {
    toggleLabel: "Allow members to configure private custom endpoints",
    toggleHelper:
      "When enabled, workspace members with generation permission can connect their own private endpoint configurations using standard text-generation protocols. Existing official routes remain unchanged.",
    enabledStatus:
      "Private custom endpoints are enabled for this workspace. Only each account holder can view status, replace, or revoke their own credentials.",
    disabledStatus: "Private custom endpoints are disabled for this workspace. Existing official routes remain unaffected.",
    disabledMemberView:
      "Custom endpoints are not enabled for this workspace. Ask a workspace owner or administrator to enable private custom endpoints before adding a configuration.",
  },
  ownership: {
    privateBadge: "Private configuration (<ownerName>)",
    credentialConfigured: "Credential: Configured (hidden)",
    credentialNotConfigured: "Credential: Not configured",
    credentialKeyless: "Credential: Not configured (keyless local loopback)",
    keyPrivacyHelper:
      "Only you can view credential status, replace, or revoke your credential. No other workspace member or administrator can access it.",
  },
  form: {
    configNameLabel: "Configuration name",
    configNameHelper: "Choose a unique name to identify this private configuration.",
    protocolLabel: "Protocol",
    protocolOptions: {
      "openai-compatible": "OpenAI-compatible Chat Completions (default)",
      "anthropic-messages": "Anthropic Messages",
      "gemini-generate-content": "Gemini Generate Content",
    },
    protocolHelpers: {
      "openai-compatible":
        "Sends generation requests to POST {baseUrl}/chat/completions and fetches available models from GET {baseUrl}/models.",
      "anthropic-messages":
        "Sends generation requests to POST {baseUrl}/v1/messages and fetches available models from GET {baseUrl}/v1/models.",
      "gemini-generate-content":
        "Sends generation requests to POST {baseUrl}/models/{model}:generateContent and fetches available models from GET {baseUrl}/models.",
    },
    baseUrlLabel: "Server base URL",
    baseUrlPlaceholder: "https://api.example.com/v1",
    baseUrlHelper:
      "Enter a valid https:// base URL (any valid port 1-65535; optional gateway path prefix allowed). Do not include userinfo, query strings, or fragments.",
    loopbackHelper:
      "Local loopback mode is enabled on this server: 127.0.0.1, ::1, and localhost (validated to loopback) are allowed over http:// or https:// on ports 1-65535, with optional credentials.",
    defaultModelLabel: "Default model ID (optional)",
    defaultModelHelper: "Leave blank to choose a model when generating or testing.",
    presetLabel: "Preset models",
    presetHelper:
      "Models returned when connecting are deduplicated and appended here. You can edit presets locally without re-fetching.",
    reasoningToggleLabel: "Endpoint supports standard reasoning effort",
    reasoningToggleHelper:
      "Enable only if your endpoint accepts standard reasoning-effort fields (low, medium, high). When disabled, no reasoning-effort field is sent.",
    reasoningEffortLabel: "Default reasoning effort",
    reasoningEffortOptions: { low: "Low", medium: "Medium", high: "High" },
    apiKeyLabel: "API credential",
    apiKeyHelper: "Write-only. Cleared after submit and never shown again. Required for public endpoints.",
    keylessCheckbox: "Connect without a credential (keyless local loopback only; sends no authentication header)",
    connectionDisclosure:
      "Your credential is encrypted at rest and bound strictly to this configuration, protocol, and base URL. Saving connects to the endpoint to list available models; no store data is sent when listing models.",
    credentialReentry:
      "Changing the server base URL or protocol invalidates the previous credential binding. Enter a fresh credential (or choose keyless local loopback if enabled) before saving. Re-entering a credential replaces the prior key and halts queued batch items once the save succeeds.",
    priceLabel: "Unit price (USD per 1M tokens, optional)",
    priceColumns: { model: "Model ID", input: "Input (USD / 1M tokens)", output: "Output (USD / 1M tokens)" },
    priceHelper:
      "Enter 0 for free usage, or leave blank for unpriced usage (spend will not be calculated). User-entered prices are never labeled as verified.",
    whitespaceNote: "Leading and trailing ASCII spaces are trimmed automatically.",
  },
  errors: {
    controlChars: "This field cannot contain line breaks or control characters.",
    baseUrl:
      "Enter a valid base URL (1 to 2,048 UTF-8 bytes) without userinfo, query parameters, fragments, or path traversal segments.",
    modelId:
      'Enter a valid model ID (1 to 200 characters) without control characters, "?", "#", "..", or ambiguous percent-encoding. For Gemini Generate Content, use a single path segment without "/".',
    apiKey:
      "Enter a valid credential (1 to 8,192 UTF-8 bytes) with no control characters. A credential is required for public endpoints.",
    destinationDenied:
      "Save blocked. This destination is not permitted by outbound security policy. Your previous saved configuration was kept unchanged, and no candidate credential was stored.",
    formInvalid:
      "Save blocked. Fix the highlighted configuration fields and try again. Your previous saved configuration was kept unchanged.",
    configNameInvalid:
      "Enter a unique configuration name. This name cannot be blank or match another private configuration.",
    priceDuplicate: "Each model ID can appear only once in the unit price table. Remove or update the duplicate row.",
    amountInvalid:
      "Enter a valid USD amount: use 0 or a positive number for unit price, or a positive number for the daily spend alert ceiling.",
  },
  panel: {
    heading: "Private custom endpoints",
    empty: "No private configurations yet. Select Add configuration to create one.",
  },
  actions: {
    addConfig: "Add configuration",
    saveConfig: "Save configuration",
    editConfig: "Edit configuration",
    deleteConfig: "Delete configuration",
    revokeCredential: "Revoke credential",
    addPreset: "Add preset model",
    removePreset: "Remove preset model",
    addPriceRow: "Add unit price row",
    removePriceRow: "Remove unit price row",
    saveCeiling: "Save daily spend ceiling",
    clearCeiling: "Clear daily spend ceiling",
    cancel: "Cancel",
  },
  revoke: {
    confirm:
      "Revoke this credential? The encrypted key will be wiped immediately and any queued batch items for this configuration will halt.",
    receipt:
      "Credential revoked and wiped. Revoked keyless metadata is retained for 90 days for workspace owner and administrator audit views.",
  },
  saveStatus: {
    localSaved: "Saved locally. No endpoint request was sent, and your active revision was not changed.",
  },
  pricing: {
    badgeSeparator: ": ",
    freeBadge: "$0.00 (Free · user-entered)",
    freeText: "Priced at $0.00 (user-entered free rate). Spend is recorded as $0.00.",
    pricedBadge: "User-entered rate",
    pricedText:
      "Estimated spend uses your user-entered split input/output rates (USD per 1M tokens) and is not a verified provider invoice.",
    unpricedBadge: "Unpriced",
    unpricedText:
      "No unit price is entered for this model. Spend is not calculated, generation is not blocked, and usage on this unpriced model is excluded from the daily budget ceiling and 80% / 100% spend alerts.",
  },
  ceiling: {
    label: "Daily spend alert ceiling (USD)",
    helper:
      "Applies to user-entered pricing on custom and unpriced endpoints. Spend accumulates per user and resets daily at midnight (<workspaceTimezone>). Alerts fire at 80% and 100% without blocking generation. Unpriced, absent-token, malformed-usage, and timed-out calls are excluded.",
  },
  audit: {
    heading: "Custom endpoint restricted audit metadata",
    notice:
      "Visible only to workspace owners and administrators. Server operators have no product read access. Custom endpoint audit metadata (sanitized origin and requested/returned model IDs) is deleted automatically after 90 days; opaque references in immutable audit history remain under existing obligations.",
    columns: [
      "Timestamp",
      "Audit Reference ID",
      "Config Ref",
      "User Ref",
      "Operation",
      "Endpoint Origin",
      "Requested Model ID",
      "Returned Model ID",
      "Identity Status",
      "Outcome / Code",
      "Failed Check",
    ],
    identityStatus: {
      verified: "Verified match",
      unverified: "unverified model identity",
      invalid: "Identity invalid",
      notApplicable: "Not applicable",
    },
    empty: "No custom endpoint audit records within the last 90 days.",
  },
  retired: {
    heading: "Retired private configurations (keyless metadata)",
    banner:
      "Visible only to workspace owners and administrators. Encrypted credentials were wiped immediately on retirement and are never shown or restorable. Only sanitized origin, model ID metadata, and opaque IDs are retained for 90 days before deletion. Rejoining the workspace does not restore wiped keys.",
    columns: ["Config Ref", "Owner Ref", "Endpoint Origin", "Requested Model ID", "Returned Model ID"],
    empty: "No retired configuration metadata within the last 90 days.",
  },
} as const;

const copy = CUSTOM_ENDPOINT_COPY;

/** Substitutes `<token>` placeholders; unknown tokens are left as written. */
export function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/<([A-Za-z]+)>/g, (whole, key: string) => (key in values ? values[key] : whole));
}

// ---------------------------------------------------------------------------
// Access (J1 Condition 6, Q12(A), OQ-1 B)

export type CustomEndpointAccess = "manage" | "member" | "disabled" | "none";

/** tenant:manage always manages the opt-in; ai:generate members see their own configs only when opted in. */
export function customEndpointAccess(permissions: readonly string[], optedIn: boolean): CustomEndpointAccess {
  if (permissions.includes("tenant:manage")) return "manage";
  if (!permissions.includes("ai:generate")) return "none";
  return optedIn ? "member" : "disabled";
}

/** Restricted metadata views and the daily ceiling are owner/admin only (Q02(c)-(d), Q15(b)). */
export function canSeeRestrictedViews(permissions: readonly string[]): boolean {
  return permissions.includes("tenant:manage");
}

// ---------------------------------------------------------------------------
// Primitive checks (Q11(a): raw control chars rejected before ASCII-space-only trim)

export const PROTOCOLS = ["openai-compatible", "anthropic-messages", "gemini-generate-content"] as const;
export type Protocol = (typeof PROTOCOLS)[number];
export const DEFAULT_PROTOCOL: Protocol = "openai-compatible";
export const REASONING_EFFORTS = ["low", "medium", "high"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

export type FieldResult<T> = { ok: true; value: T } | { ok: false; error: string };

export function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

export function trimAsciiSpaces(value: string): string {
  return value.replace(/^ +| +$/g, "");
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

export function validateModelId(raw: string, protocol: Protocol): FieldResult<string> {
  if (hasControlChars(raw)) return { ok: false, error: copy.errors.controlChars };
  const value = trimAsciiSpaces(raw);
  const length = [...value].length;
  const bad =
    value.trim().length === 0 ||
    length > 200 ||
    /[?#%\\]/.test(value) ||
    value.includes("..") ||
    LONE_SURROGATE.test(value) ||
    (protocol === "gemini-generate-content" && (value.includes("/") || value === "."));
  return bad ? { ok: false, error: copy.errors.modelId } : { ok: true, value };
}

/** Optional model ID: blank (after trim) means unset (S-1). */
export function validateOptionalModelId(raw: string, protocol: Protocol): FieldResult<string | null> {
  if (hasControlChars(raw)) return { ok: false, error: copy.errors.controlChars };
  if (trimAsciiSpaces(raw) === "") return { ok: true, value: null };
  return validateModelId(raw, protocol);
}

// ---------------------------------------------------------------------------
// Base URL (public https, or opted-in loopback; Q11(c), 5d(ii)). Mirrors B1
// canonicalBase (server/src/modules/ai/custom.ts:18-43) and isPublicAddress
// (server/src/modules/outbound.ts:24-45). The server's localhost DNS-answer check
// cannot run in the browser and stays server-side.

const LOOPBACK_AUTHORITY = /^(127\.0\.0\.1|\[::1\]|localhost)(:\d+)?$/i;
const RESERVED_TLD = /\.(localhost|local|internal|lan|home|test|invalid|localdomain|home\.arpa)$/i;

function ipv4Octets(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const parts = m.slice(1);
  if (parts.some((p) => p.length > 1 && p.startsWith("0"))) return null;
  const octets = parts.map(Number);
  return octets.every((o) => o <= 255) ? octets : null;
}

function isReservedIpv4([a, b, c, d]: number[]): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    (a === 168 && b === 63 && c === 129 && d === 16)
  );
}

/** Expands a WHATWG-serialized (hex-only) IPv6 address to 8 hextets. */
function ipv6Hextets(address: string): number[] | null {
  const halves = address.split("::");
  if (halves.length > 2) return null;
  const parse = (s: string): string[] => (s === "" ? [] : s.split(":"));
  const head = parse(halves[0]);
  const tail = halves.length === 2 ? parse(halves[1]) : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0) return null;
  const parts = [...head, ...new Array<string>(fill).fill("0"), ...tail];
  if (parts.length !== 8 || !parts.every((p) => /^[0-9a-f]{1,4}$/i.test(p))) return null;
  return parts.map((p) => parseInt(p, 16));
}

/** Strict global-unicast allowlist: 2000::/3 minus 2001::/23, 2001:db8::/32, 2002::/16, 3fff::/20. */
function isPublicIpv6(h: number[]): boolean {
  return (
    (h[0] & 0xe000) === 0x2000 &&
    !(h[0] === 0x2001 && h[1] < 0x200) &&
    !(h[0] === 0x2001 && h[1] === 0xdb8) &&
    h[0] !== 0x2002 &&
    !(h[0] === 0x3fff && h[1] < 0x1000)
  );
}

const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

function isPublicHostname(host: string): boolean {
  if (host.includes(":")) {
    const hextets = ipv6Hextets(host);
    return hextets !== null && isPublicIpv6(hextets);
  }
  const v4 = ipv4Octets(host);
  if (v4) return !isReservedIpv4(v4);
  return host.includes(".") && !RESERVED_TLD.test(host) && host.split(".").every((l) => HOST_LABEL.test(l));
}

const BAD_PERCENT = /%(?![89a-f][0-9a-f])/i;

function canonicalHost(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
}

function isLoopbackHost(host: string): boolean {
  return host === "127.0.0.1" || host === "::1" || host === "localhost";
}

/** Returns the canonical base (href without trailing slashes) for a valid, allowed base URL. */
export function validateBaseUrl(raw: string, protocol: Protocol, allowLoopback = false): FieldResult<string> {
  if (hasControlChars(raw)) return { ok: false, error: copy.errors.controlChars };
  const value = trimAsciiSpaces(raw);
  const syntax = { ok: false as const, error: copy.errors.baseUrl };
  const denied = { ok: false as const, error: copy.errors.destinationDenied };
  if (value.trim().length === 0 || utf8ByteLength(value) > 2048) return syntax;
  if (!/^https?:\/\/[^/]/i.test(value) || /[\\?#\s]/u.test(value) || /\/\.{1,2}(?:\/|$)/.test(value)) return syntax;
  const authority = value.split("/")[2];
  if (/[@%]/.test(authority)) return syntax;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return syntax;
  }
  const host = canonicalHost(url);
  if (url.port === "0") return syntax;
  if (isLoopbackHost(host)) {
    if (!LOOPBACK_AUTHORITY.test(authority) || !allowLoopback) return denied;
  } else if (!isPublicHostname(host) || url.protocol !== "https:") {
    return denied;
  }

  const base = url.href.replace(/\/+$/, "");
  if (utf8ByteLength(base) > 2048 || BAD_PERCENT.test(base) || BAD_PERCENT.test(value)) return syntax;
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return syntax;
  }
  if (/\s/u.test(path)) return syntax;
  if (protocol === "anthropic-messages" && base.endsWith("/v1")) return syntax;
  return { ok: true, value: base };
}

/** Canonical form used for comparisons; falls back to the ASCII-trimmed input when it does not parse. */
export function canonicalBaseUrl(raw: string): string {
  const value = trimAsciiSpaces(raw);
  try {
    return new URL(value).href.replace(/\/+$/, "");
  } catch {
    return value;
  }
}

export function isLoopbackBaseUrl(value: string): boolean {
  try {
    return isLoopbackHost(canonicalHost(new URL(trimAsciiSpaces(value))));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Credential (write-only; never echoed)

export function validateApiKey(raw: string, required: boolean): FieldResult<string | null> {
  const invalid = { ok: false as const, error: copy.errors.apiKey };
  if (hasControlChars(raw)) return invalid;
  const value = trimAsciiSpaces(raw);
  if (value === "") return required ? invalid : { ok: true, value: null };
  if (value.trim().length === 0) return invalid;
  const bytes = utf8ByteLength(value);
  return bytes > 8192 ? invalid : { ok: true, value };
}

// ---------------------------------------------------------------------------
// Pricing ($0 free vs null unpriced, USD per 1M tokens; Q02(b), 8b(a))

export type UnitPrice = number | null;
export interface PriceRow {
  model: string;
  inputUsdPerMillion: UnitPrice;
  outputUsdPerMillion: UnitPrice;
}
export interface PriceRowDraft {
  model: string;
  inputUsdPerMillion: string;
  outputUsdPerMillion: string;
}

export function parseUnitPrice(raw: string): FieldResult<UnitPrice> {
  if (hasControlChars(raw)) return { ok: false, error: copy.errors.controlChars };
  const value = trimAsciiSpaces(raw);
  if (value === "") return { ok: true, value: null };
  if (!/^\d+(\.\d+)?$/.test(value)) return { ok: false, error: copy.errors.amountInvalid };
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? { ok: true, value: n } : { ok: false, error: copy.errors.amountInvalid };
}

export type PricingStatus = "free" | "priced" | "unpriced";

/** Spend is only calculable when both split rates are entered; both 0 is the free rate. */
export function pricingStatus(row: PriceRow | undefined): PricingStatus {
  if (!row || row.inputUsdPerMillion === null || row.outputUsdPerMillion === null) return "unpriced";
  return row.inputUsdPerMillion === 0 && row.outputUsdPerMillion === 0 ? "free" : "priced";
}

export function pricingCopy(status: PricingStatus): { badge: string; text: string } {
  if (status === "free") return { badge: copy.pricing.freeBadge, text: copy.pricing.freeText };
  if (status === "priced") return { badge: copy.pricing.pricedBadge, text: copy.pricing.pricedText };
  return { badge: copy.pricing.unpricedBadge, text: copy.pricing.unpricedText };
}

// ---------------------------------------------------------------------------
// Owner/admin daily ceiling (Q02(c)-(d)); blank means no ceiling and the ceiling must be > 0.

export function parseDailyCeiling(raw: string): FieldResult<number | null> {
  if (hasControlChars(raw)) return { ok: false, error: copy.errors.controlChars };
  const value = trimAsciiSpaces(raw);
  if (value === "") return { ok: true, value: null };
  const n = Number(value);
  return /^\d+(\.\d+)?$/.test(value) && Number.isFinite(n) && n > 0
    ? { ok: true, value: n }
    : { ok: false, error: copy.errors.amountInvalid };
}

// ---------------------------------------------------------------------------
// Config drafts and in-memory state (OQ-1 B, 2b(ii)) - no storage, no network.

export type CredentialStatus = "configured" | "keyless" | "none";

export interface StoredCustomConfig {
  pin?: { model: string; reasoningEffort?: ReasoningEffort };
  id: string;
  revision?: number;
  inactive?: boolean;
  consentCategories?: string[];
  configName: string;
  protocol: Protocol;
  baseUrl: string;
  defaultModelId: string | null;
  presetModels: string[];
  supportsReasoningEffort: boolean;
  reasoningEffort?: ReasoningEffort;
  prices: PriceRow[];
  credential: CredentialStatus;
}

export interface CustomConfigDraft {
  configName: string;
  protocol: Protocol;
  baseUrl: string;
  apiKey: string;
  keyless: boolean;
  defaultModelId: string;
  presetModels: string[];
  supportsReasoningEffort: boolean;
  reasoningEffort: ReasoningEffort | "";
  prices: PriceRowDraft[];
}

export type DraftField =
  | "configName"
  | "baseUrl"
  | "apiKey"
  | "defaultModelId"
  | "presetModels"
  | "reasoningEffort"
  | "prices";

export function emptyDraft(): CustomConfigDraft {
  return {
    configName: "",
    protocol: DEFAULT_PROTOCOL,
    baseUrl: "",
    apiKey: "",
    keyless: false,
    defaultModelId: "",
    presetModels: [],
    supportsReasoningEffort: false,
    reasoningEffort: "",
    prices: [],
  };
}

/** Editing an existing config starts from its saved values; the credential field is always blank. */
export function draftFromConfig(config: StoredCustomConfig): CustomConfigDraft {
  return {
    configName: config.configName,
    protocol: config.protocol,
    baseUrl: config.baseUrl,
    apiKey: "",
    keyless: config.credential === "keyless",
    defaultModelId: config.defaultModelId ?? "",
    presetModels: [...config.presetModels],
    supportsReasoningEffort: config.supportsReasoningEffort,
    // The form's effort select shows "medium" when blank; seed the draft with the same value.
    reasoningEffort: config.supportsReasoningEffort ? (config.reasoningEffort ?? "medium") : "",
    prices: config.prices.map((p) => ({
      model: p.model,
      inputUsdPerMillion: p.inputUsdPerMillion === null ? "" : String(p.inputUsdPerMillion),
      outputUsdPerMillion: p.outputUsdPerMillion === null ? "" : String(p.outputUsdPerMillion),
    })),
  };
}

/** Q08(a): a changed base URL or protocol on an existing config needs a fresh credential (or keyless). */
export function needsCredentialReentry(existing: StoredCustomConfig | undefined, draft: CustomConfigDraft): boolean {
  if (!existing) return false;
  return canonicalBaseUrl(draft.baseUrl) !== canonicalBaseUrl(existing.baseUrl) || draft.protocol !== existing.protocol;
}

/**
 * 5d(ii) (C1 L104): keyless applies only when the server loopback flag is on AND the base URL
 * validates as a loopback URL for the protocol. This one predicate drives the keyless checkbox,
 * the disabled credential field and validateDraft.
 */
export function isKeylessEligible(baseUrl: string, protocol: Protocol, allowLoopback: boolean | undefined): boolean {
  if (allowLoopback !== true) return false;
  const url = validateBaseUrl(baseUrl, protocol, true);
  return url.ok && isLoopbackBaseUrl(url.value);
}

export interface ValidationContext {
  configs: readonly StoredCustomConfig[];
  editingId?: string;
  allowLoopback?: boolean;
}

export type DraftValidation =
  | { ok: true; config: Omit<StoredCustomConfig, "id">; apiKey: string | null }
  | { ok: false; errors: Partial<Record<DraftField, string>> };

export function validateDraft(draft: CustomConfigDraft, ctx: ValidationContext): DraftValidation {
  const errors: Partial<Record<DraftField, string>> = {};
  const existing = ctx.configs.find((c) => c.id === ctx.editingId);
  const protocol = draft.protocol;

  let configName = "";
  if (hasControlChars(draft.configName)) errors.configName = copy.errors.controlChars;
  else {
    configName = trimAsciiSpaces(draft.configName);
    const taken = ctx.configs.some((c) => c.id !== ctx.editingId && c.configName === configName);
    if (configName.trim().length === 0 || taken) errors.configName = copy.errors.configNameInvalid;
  }

  const allowLoopback = ctx.allowLoopback === true;
  const url = validateBaseUrl(draft.baseUrl, protocol, allowLoopback);
  if (!url.ok) errors.baseUrl = url.error;

  const keyless = draft.keyless && isKeylessEligible(draft.baseUrl, protocol, allowLoopback);
  const keyRequired = !keyless && (!existing || needsCredentialReentry(existing, draft) || existing.credential !== "configured");
  const key = keyless ? ({ ok: true, value: null } as const) : validateApiKey(draft.apiKey, keyRequired);
  if (!key.ok) errors.apiKey = key.error;

  const defaultModel = validateOptionalModelId(draft.defaultModelId, protocol);
  if (!defaultModel.ok) errors.defaultModelId = defaultModel.error;

  const presets: string[] = [];
  for (const raw of draft.presetModels) {
    const r = validateModelId(raw, protocol);
    if (!r.ok) {
      errors.presetModels = r.error;
      break;
    }
    if (!presets.includes(r.value)) presets.push(r.value);
  }

  let reasoningEffort: ReasoningEffort | undefined;
  if (draft.supportsReasoningEffort) {
    // A blank effort saves as "medium", the value the form's select displays by default.
    const effort = draft.reasoningEffort === "" ? "medium" : draft.reasoningEffort;
    if (REASONING_EFFORTS.includes(effort)) reasoningEffort = effort;
    else errors.reasoningEffort = copy.errors.formInvalid;
  }

  const prices: PriceRow[] = [];
  for (const row of draft.prices) {
    const model = validateModelId(row.model, protocol);
    const input = parseUnitPrice(row.inputUsdPerMillion);
    const output = parseUnitPrice(row.outputUsdPerMillion);
    if (!model.ok) errors.prices = model.error;
    else if (!input.ok) errors.prices = input.error;
    else if (!output.ok) errors.prices = output.error;
    else if (prices.some((p) => p.model === model.value)) errors.prices = copy.errors.priceDuplicate;
    else prices.push({ model: model.value, inputUsdPerMillion: input.value, outputUsdPerMillion: output.value });
    if (errors.prices) break;
  }

  if (Object.keys(errors).length > 0 || !url.ok || !key.ok || !defaultModel.ok) return { ok: false, errors };

  const credential: CredentialStatus = keyless
    ? "keyless"
    : key.value !== null
      ? "configured"
      : (existing?.credential ?? "none");
  const config: Omit<StoredCustomConfig, "id"> = {
    configName,
    protocol,
    baseUrl: url.value,
    defaultModelId: defaultModel.value,
    presetModels: presets,
    supportsReasoningEffort: draft.supportsReasoningEffort,
    prices,
    credential,
  };
  if (reasoningEffort) config.reasoningEffort = reasoningEffort;
  return { ok: true, config, apiKey: key.value };
}

/** The write-only credential leaves the draft as soon as a submit is attempted. */
export function clearCredential(draft: CustomConfigDraft): CustomConfigDraft {
  return { ...draft, apiKey: "" };
}

export function upsertConfig(
  configs: readonly StoredCustomConfig[],
  config: Omit<StoredCustomConfig, "id">,
  id: string,
): StoredCustomConfig[] {
  const next: StoredCustomConfig = { ...config, id };
  return configs.some((c) => c.id === id) ? configs.map((c) => (c.id === id ? next : c)) : [...configs, next];
}

export function removeConfig(configs: readonly StoredCustomConfig[], id: string): StoredCustomConfig[] {
  return configs.filter((c) => c.id !== id);
}

export function credentialStatusCopy(status: CredentialStatus): string {
  if (status === "configured") return copy.ownership.credentialConfigured;
  if (status === "keyless") return copy.ownership.credentialKeyless;
  return copy.ownership.credentialNotConfigured;
}

// ---------------------------------------------------------------------------
// S11-C1b 4222E1CF, sections 2–5, 7, 9 and 15.
const staleConfiguration = "This configuration was updated in another session. Reload the latest configuration before saving your changes.";
export const connectionCopy = {
  reload: "Reload the latest configuration",
  reconnect: "reconnect",
  unavailable: "unavailable",
  saved: "Saved. Models listed; generation not yet tested.",
  merged: "Available models were deduplicated and added to your preset list.",
  replaced: "Previous endpoint presets were cleared and replaced with the newly listed models.",
  held: "Saved offline (inactive). Live model listing was skipped because this host is currently held pending qualification checks. No outbound request was sent.",
  inactive: "Inactive (held host)",
  holdHelp: "This configuration will remain inactive until the host hold clears and a live model-list fetch succeeds.",
  blocked: "Testing is blocked while this host is held pending qualification checks. No outbound request can be sent.",
  disclosure: "Data sent to your custom endpoint",
  products: "Product copy generation sends only non-archived product fields: brand, product name, SKU, category, price (USD), existing description (truncated to 500 characters), existing SEO title, target field description, language, tone, character limit, and JSON formatting instructions.",
  site: "Site hero copy generation sends only: brand, template name, current kicker, current headline, current description, current CTA, up to 5 ready featured products (name and category only), target field description, language, tone, character limit, and JSON formatting instructions.",
  excluded: "Never sent: other tenants' data, archived products, customer identities, member lists or email addresses, tenant or user IDs, session cookies, store integration tokens, internal headers, server environment variables, internal file paths, audit logs, or credentials.",
  boundary: "Responses from your endpoint are validated against the required JSON copy schema and character limits before saving. Returned instructions are never executed.",
  consent: "Confirm outbound data sharing for this endpoint",
  summary: "You are about to send approved product or site hero copy fields to <endpointOrigin> using the <protocol> protocol. Review the data categories above before confirming.",
  approve: "I confirm that approved product and site hero copy fields may be sent to <endpointOrigin>.",
  confirm: "Confirm and continue",
  test: "Test connection",
  pick: "Choose a model to test",
  prompt: "This configuration has no default model ID. Pick a preset model or enter a valid model ID to run the connection test.",
  missing: "Select or enter a model ID before confirming the test.",
  notice: "Sends one short made-up message to <endpointOrigin> using your key. None of your store data is sent. The provider may charge for about 200 tokens.",
  keyless: "Keyless local loopback mode is enabled for this configuration: no API key header will be sent with this test.",
  send: "Confirm and send test",
  helper: "No request is sent until you confirm. Sends one synthetic {\"ok\":true} check with no retries and a 15-second timeout.",
  lifetime: "Test result stays visible for 24 hours or until a retiring configuration change (model, reasoning effort, base URL, protocol, or configuration name), whichever comes first. Unit-price and preset-only edits keep this result visible until its existing expiry.",
  expired: "No current test result (expired or configuration revision changed).",
  limit: "Test limit reached for this configuration (10 tests per configuration per hour, one at a time). Only tests actually sent to the endpoint count toward this limit. Wait before running another test; normal generation is not affected.",
  pass: "Test passed. The endpoint returned {\"ok\": true} and matched model \"<modelId>\".",
  mismatch: "Test passed — unverified model identity. The endpoint returned {\"ok\": true}, but returned model \"<returnedModelId>\" instead of requested \"<requestedModelId>\". This result is never counted as verified.",
  json_parse: "Test failed (JSON parse check): the endpoint's reply could not be parsed as a JSON object. Raw reply text is not stored.",
  ok_field_mismatch: "Test failed (required {\"ok\": true} field check): the endpoint returned JSON, but it did not contain \"ok\": true. Raw reply text is not stored.",
  absent: "Token counts were not returned by this endpoint. Output was accepted without estimating tokens. Spend was not calculated and was not added to your daily total.",
  malformed: "Malformed usage: the endpoint returned invalid token counts (partial, negative, non-integer, or non-numeric). Output was accepted, but cost was not estimated or calculated and was not added to your daily total.",
  denied: "Only the account holder who owns this private configuration can view its credential status, replace, or revoke it.",
  stale: staleConfiguration,
  postCommitSync: {
    readback: "Your configuration change was saved on the server, but the latest configuration could not be reloaded yet. Reload the latest configuration to view the active revision.",
    pricePatch: "Your configuration change was saved on the server, but one or more unit-price updates could not be finished. Reload the latest configuration to check status and re-apply any unsaved unit prices.",
  },
  context: "Request rejected because workspace or user context cannot be overridden in the URL.",
  unsent: "No request was sent, and this attempt does not count toward your hourly test limit.",
  discovery: {
    PROVIDER_MODEL_LIST_INVALID: "Save blocked. The endpoint returned an invalid model-list response. Your previous saved configuration was kept unchanged, and no candidate credential was stored. Check the selected protocol and server base URL, then try again.",
    PROVIDER_MODEL_LIST_EMPTY: "Save blocked. The endpoint returned no usable models. Your previous saved configuration was kept unchanged, and no candidate credential was stored. Confirm that this endpoint exposes at least one valid model ID.",
    VALIDATION_FAILED: "Save blocked. Fix the highlighted configuration fields and try again. Your previous saved configuration was kept unchanged.",
    OUTBOUND_DESTINATION_DENIED: "Save blocked. This destination is not permitted by outbound security policy. Your previous saved configuration was kept unchanged, and no candidate credential was stored.",
    OUTBOUND_NETWORK_ERROR: "Save blocked. The server could not be reached to list models. Check the base URL and TLS certificate status, then try again. Your previous saved configuration was kept unchanged, and no candidate credential was stored.",
    OUTBOUND_REDIRECT_DENIED: "Save blocked. Redirects are blocked for security, and your credential was not forwarded. Check the exact server base URL and try again. Your previous saved configuration was kept unchanged.",
    PROVIDER_BODY_TOO_LARGE: "Save blocked. The endpoint's model-list response exceeded the 6 MiB size limit. Your previous saved configuration was kept unchanged, and no candidate credential was stored.",
    OUTBOUND_ENCODING_DENIED: "Save blocked. The endpoint returned an unsupported compressed response encoding while listing models. Your previous saved configuration was kept unchanged, and no candidate credential was stored.",
    PROVIDER_HTTP_ERRORAuth: "Save blocked. The endpoint denied access while listing models. Verify your credential and endpoint permissions, then try again. Your previous saved configuration was kept unchanged, and no candidate credential was stored.",
    PROVIDER_HTTP_ERROR: "Save blocked. The endpoint rejected the model-list request. Verify both the server base URL path and the selected protocol, then try again. Your previous saved configuration was kept unchanged.",
    PROVIDER_HTTP_ERRORBusy: "Save blocked. The endpoint reported a temporary availability or upstream quota error while listing models. Try saving again later. Your previous saved configuration was kept unchanged, and no candidate credential was stored.",
    PROVIDER_TIMEOUT: "Save blocked. The server did not respond in time while listing models (timeout). Do not assume the endpoint charged nothing: the provider may still have processed the request. Because the outcome is unclear, this attempt is not counted in your spend or usage totals. Your previous saved configuration was kept unchanged, and no candidate credential was stored. Try again later."
  },
  checks: {
    PROVIDER_IDENTITY_INVALID: "Test failed (model identity check): the endpoint returned a missing or empty model identity.",
    OUTBOUND_DESTINATION_DENIED: "Test failed (destination policy check): the destination is not permitted by outbound security policy. This blocked attempt does not count toward your hourly test limit.",
    OUTBOUND_NETWORK_ERROR: "Test failed (network and TLS reachability check): the endpoint server could not be reached. Verify the base URL and TLS certificate status.",
    OUTBOUND_REDIRECT_DENIED: "Test failed (redirect policy check): the endpoint returned a redirect, which is blocked. Your credential was not forwarded.",
    PROVIDER_BODY_TOO_LARGE: "Test failed (response size limit check): the endpoint's response exceeded the 6 MiB limit.",
    OUTBOUND_ENCODING_DENIED: "Test failed (response encoding check): the endpoint returned an unsupported compressed response encoding.",
    PROVIDER_MODEL_NOT_FOUND: "Test failed (model lookup check): the endpoint reported that model \"<modelId>\" was not found.",
    PROVIDER_HTTP_ERRORAuth: "Test failed (endpoint access check): the endpoint denied access. Verify your saved credential and endpoint permissions.",
    PROVIDER_HTTP_ERROR: "Test failed (endpoint HTTP response check): the endpoint rejected the test request. Check both the server base URL path and model ID \"<modelId>\".",
    PROVIDER_HTTP_ERRORBusy: "Test failed (endpoint availability check): the endpoint reported an upstream quota limit or temporary server error.",
    PROVIDER_TIMEOUT: "Test failed (15-second timeout check): the server did not respond within 15 seconds. Do not assume this test was free upstream; because the outcome is unclear, it is not counted in your spend or usage totals."
  }
} as const;

export type DataCategory = "products" | "site";
export interface ConfigTarget { configRef: string; revision: number }
export interface MaskedConfig extends ConfigTarget {
  name: string;
  protocol: Protocol;
  baseUrl: string;
  hasCredential: boolean;
  inactive: boolean;
  consentCategories: string[];
  defaultModelId: string | null;
  supportsReasoningEffort: boolean;
  reasoningEffort: ReasoningEffort | null;
  presetModels: string[];
  prices: PriceRow[];
  pin: unknown;
}

export function isHeldCustomHost(baseUrl: string) {
  try {
    return /^dashscope[^.]*\.aliyuncs\.com$/i.test(new URL(baseUrl).hostname);
  } catch {
    return false;
  }
}

// Discovery, including merging fetched IDs into presets, is committed by the server.
export function projectMaskedCustomConfig(raw: MaskedConfig, target: ConfigTarget, discovered = false): StoredCustomConfig {
  if (raw?.configRef !== target.configRef || raw.revision !== target.revision ||
      typeof raw.hasCredential !== "boolean" || !Array.isArray(raw.presetModels) ||
      !Array.isArray(raw.consentCategories) || !PROTOCOLS.includes(raw.protocol)) {
    throw { code: "PROVIDER_MODEL_LIST_INVALID" };
  }
  const presetModels = new Set<string>();
  for (const entry of raw.presetModels) {
    if (typeof entry !== "string") continue;
    const checked = validateModelId(entry, raw.protocol);
    if (checked.ok) presetModels.add(checked.value);
  }
  const pin = raw.pin as { model_id?: unknown; reasoning_effort?: ReasoningEffort | null } | null;
  const inactive = raw.inactive || isHeldCustomHost(raw.baseUrl);
  if (discovered && !inactive && !presetModels.size) throw { code: "PROVIDER_MODEL_LIST_EMPTY" };
  return {
    ...(typeof pin?.model_id === "string" && { pin: { model: pin.model_id,
      ...(pin.reasoning_effort && { reasoningEffort: pin.reasoning_effort }) } }),
    id: raw.configRef, revision: raw.revision, configName: raw.name, protocol: raw.protocol,
    baseUrl: raw.baseUrl, inactive, defaultModelId: raw.defaultModelId,
    credential: raw.hasCredential ? "configured" : isLoopbackBaseUrl(raw.baseUrl) ? "keyless" : "none",
    presetModels: [...presetModels], supportsReasoningEffort: raw.supportsReasoningEffort,
    reasoningEffort: raw.reasoningEffort ?? undefined,
    consentCategories: raw.consentCategories.filter(c => c === "products" || c === "site"),
    prices: raw.prices.map(({ model, inputUsdPerMillion, outputUsdPerMillion }) =>
      ({ model, inputUsdPerMillion, outputUsdPerMillion })),
  };
}

export function connectionError(error: unknown, testing = false, modelId = ""): string {
  const e = error as { code?: string; stage?: string; details?: Record<string, unknown>; failedCheck?: string; retryable?: boolean };
  const code = e?.code;
  const c = connectionCopy;
  if (code === "POST_COMMIT_SYNC_FAILED") {
    return e.stage === "price_patch" ? c.postCommitSync.pricePatch : c.postCommitSync.readback;
  }
  const preflight = code === "PERMISSION_DENIED" ? c.denied
    : code === "CONFIG_UNAVAILABLE" ? c.stale
    : code === "INVALID_AI_CONTEXT" ? c.context
    : code === "CREDENTIAL_REENTRY_REQUIRED" ? copy.form.credentialReentry
    : code === "VALIDATION_FAILED" ? (testing ? c.missing : copy.errors.formInvalid) : null;
  if (preflight) return testing ? preflight + " " + c.unsent : preflight;
  if (testing && code === "TEST_RATE_LIMITED") return c.limit;
  if (testing && code === "TEST_RESPONSE_INVALID") {
    return (e.failedCheck ?? e.details?.failedCheck) === "ok_field_mismatch" ? c.ok_field_mismatch : c.json_parse;
  }
  const status = Number(e?.details?.upstreamStatus);
  let key = code === "NETWORK_UNREACHABLE" ? "OUTBOUND_NETWORK_ERROR" : code;
  if (code === "PROVIDER_HTTP_ERROR") {
    if (status === 401 || status === 403) key += "Auth";
    else if (status === 429 || status >= 500 || e.retryable) key += "Busy";
  }
  const catalog: Record<string, string> = testing ? c.checks : c.discovery;
  return key && Object.prototype.hasOwnProperty.call(catalog, key) ? fillTemplate(catalog[key], { modelId: modelId.trim() || c.unavailable })
    : testing ? c.checks.OUTBOUND_NETWORK_ERROR : copy.errors.formInvalid;
}

export interface TestDisplay { message: string; warning: boolean; usage?: string; expires: number; expiresAt?: string }

const testLifetime = 86_400_000;
const isoExpiry = z.iso.datetime({ offset: true });

export interface TestStatus { lastResult: unknown; expiresAt?: unknown; expiresInMs?: unknown }

export function restoreTestDisplay(status: TestStatus | null, fallbackModel = ""): TestDisplay | null {
  if (status?.lastResult == null) return null;
  const { lastResult, expiresAt, expiresInMs } = status;
  const now = Date.now();
  const iso = isoExpiry.safeParse(expiresAt).data;
  const timestamp = iso ? Date.parse(iso) : NaN;
  let expires: number;
  if (expiresInMs != null) {
    if (typeof expiresInMs !== "number" || !Number.isFinite(expiresInMs) || expiresInMs <= 0) return null;
    expires = now + Math.min(expiresInMs, testLifetime);
  } else {
    if (!Number.isFinite(timestamp) || timestamp <= now) return null;
    expires = Math.min(timestamp, now + testLifetime);
  }
  const display = testDisplay(lastResult, undefined, fallbackModel, expires);
  if (Number.isFinite(timestamp)) display.expiresAt = iso;
  return display;
}

export function testDisplay(raw: unknown, expected?: string, fallbackModel = "", expires = Date.now() + testLifetime): TestDisplay {
  const c = connectionCopy;
  const failure = (message: string) => ({ message, warning: true, expires });
  if (!raw || typeof raw !== "object") return failure(c.json_parse);
  const r = raw as Record<string, unknown>;
  if (r.testPassed === false) {
    // A stored test may have used an explicit model other than the default.
    for (const candidate of [expected, r.requestedModel, fallbackModel]) {
      if (typeof candidate !== "string") continue;
      const model = validateModelId(candidate, "openai-compatible");
      if (model.ok) return failure(connectionError(r, true, model.value));
    }
    return failure(connectionError(r, true));
  }
  if (r.testPassed !== true) return failure(c.ok_field_mismatch);
  const { requestedModel, returnedModel } = r;
  if (typeof requestedModel !== "string" || !requestedModel.trim() || (expected && requestedModel !== expected)
    || typeof returnedModel !== "string" || !returnedModel.trim() || hasControlChars(returnedModel)) {
    return failure(c.checks.PROVIDER_IDENTITY_INVALID);
  }
  const warning = requestedModel !== returnedModel;
  if (r.identityStatus !== (warning ? "unverified_model_identity" : "verified")) {
    return failure(c.checks.PROVIDER_IDENTITY_INVALID);
  }
  return {
    warning, expires,
    message: fillTemplate(warning ? c.mismatch : c.pass, {
      modelId: requestedModel, requestedModelId: requestedModel, returnedModelId: returnedModel,
    }),
    usage: r.usageStatus === "absent" ? c.absent : r.usageStatus === "malformed_usage" ? c.malformed : undefined,
  };
}

// S11-C1 §§4.3–7.3. Keep generation errors separate from discovery and Test.
export const generationCopy = {
  "held": "Generation is unavailable for this configuration while its host is held pending qualification checks. Choose another configuration or wait until the hold clears and model listing succeeds.",
  "config": "Custom endpoint configuration",
  "model": [
    "Model ID",
    "Pick a preset model or enter any valid model ID. Valid freehand model IDs outside the fetched list run directly."
  ],
  "effort": "Reasoning effort",
  "override": "Overrides entered here apply to this single request only and do not modify your saved configuration or retire its revision.",
  "summary": "Destination: <endpointOrigin> · Protocol: <protocol> · Model: <modelId> · Pricing: <pricingStatus>",
  "missing": "Select a preset model or enter a model ID before generating. This configuration has no default model.",
  "retired": [
    "Your previously pinned selection belongs to an older revision of this configuration. Revalidate this pin for the current revision, choose a different selection, or cancel.",
    "Revalidate pin",
    "Choose another",
    "Cancel"
  ],
  "recovery": [
    "Edit settings",
    "Return to previous selection",
    "Cancel"
  ],
  "VALIDATION_FAILED": "Request could not be submitted. Check your selected configuration, model ID, and input fields, then try again.",
  "staticDenied": "Request blocked. This configuration's destination is not allowed by outbound security policy. Edit the server base URL or cancel.",
  "LLM_MODEL_NOT_ALLOWED": "The entered model ID is not valid for this protocol. Correct the model ID and try again.",
  "INVALID_AI_CONTEXT": "Request rejected because workspace or user context cannot be overridden in the URL.",
  "CONFIG_UNAVAILABLE": "This configuration changed before your request was accepted. Reload the updated configuration, revalidate your selection if prompted, and submit again.",
  "PERMISSION_DENIED": "You need generation permission in this workspace. Ask a workspace administrator for access.",
  "CUSTOM_CONSENT_REQUIRED": "Consent is required for <endpointOrigin> before sending data. Review and confirm consent to continue.",
  "revoked": "This custom configuration is no longer active because it was revoked or deleted. No request was sent. Choose another configuration or create a new one.",
  "OUTBOUND_DESTINATION_DENIED": "Request blocked before connecting because the endpoint's resolved address is not permitted by outbound security policy. Verify the server base URL or contact your administrator.",
  "OUTBOUND_NETWORK_ERROR": "Could not reach the custom endpoint server. Verify the server base URL, network availability, and TLS certificate status, then submit again manually.",
  "OUTBOUND_REDIRECT_DENIED": "Request blocked because the endpoint returned a redirect. Redirects are not followed, and your credential and prompts were not forwarded. Check the exact server base URL.",
  "OUTBOUND_ENCODING_DENIED": "Request failed because the endpoint returned a compressed response encoding that is not permitted. Configure the endpoint to support uncompressed (identity) responses.",
  "oversize": "Request was not sent because the payload exceeded the 6 MiB size limit. Shorten the input text and try again.",
  "PROVIDER_BODY_TOO_LARGE": "Generation failed because the endpoint's response exceeded the 6 MiB size limit and was aborted. No suggestion was saved.",
  "PROVIDER_TIMEOUT": "The server did not respond in time (timeout). Do not assume this request was free upstream: the provider may still have processed and billed it. Because the outcome is unclear, this attempt is not counted in your spend or usage totals. No suggestion was saved; submit again manually if needed.",
  "PROVIDER_MODEL_NOT_FOUND": "The endpoint reported that model \"<modelId>\" was not found. Check the exact model ID spelling or choose another model from your preset list.",
  "PROVIDER_HTTP_ERROR": "The endpoint rejected this request. Check both your server base URL path and the selected model ID \"<modelId>\", then try again.",
  "auth": "The endpoint denied access to this request. Verify that your saved credential is valid and has permission to call this endpoint and model.",
  "busy": "The endpoint reported an upstream quota limit or temporary server error. Check your upstream service status or submit again manually later.",
  "identity": [
    "unverified model identity",
    "Warning — unverified model identity: you requested \"<requestedModelId>\", but the endpoint returned \"<returnedModelId>\". This output is allowed, but it is never counted as a verified result. Both model IDs were recorded in restricted audit history.",
    "Spend was calculated using your entered unit prices."
  ],
  "PROVIDER_IDENTITY_INVALID": "Generation failed because the endpoint did not return a valid model identity (missing or empty model ID). No suggestion was saved, and this result cannot be treated as matched or verified.",
  "OUTPUT_SCHEMA_INVALID": "Generation failed because the endpoint's response did not match the required JSON copy schema or exceeded the <maxChars>-character field limit. No suggestion was saved.",
  "absent": [
    "Token counts not returned",
    "Token counts were not returned by this endpoint. Output was accepted without estimating tokens. Spend was not calculated and was not added to your daily total."
  ],
  "malformed_usage": [
    "malformed usage",
    "Malformed usage: the endpoint returned invalid token counts (partial, negative, non-integer, or non-numeric). Output was accepted, but cost was not estimated or calculated and was not added to your daily total."
  ],
  "notice80": "Daily spend alert (80%): total recorded daily spend has reached <totalSpendUsd> of your <dailyCeilingUsd> daily ceiling. Generation continues without interruption.",
  "popup80": [
    "80% of daily spend ceiling reached",
    "Total recorded daily spend has reached <totalSpendUsd> of the <dailyCeilingUsd> daily ceiling (resets at midnight <workspaceTimezone>). This alert is informational only and does not block generation. Unpriced, absent-token, malformed-usage, and timed-out calls are not included in this total.",
    "Dismiss"
  ],
  "notice100": "Daily spend alert (100%): total recorded daily spend has reached <totalSpendUsd> of your <dailyCeilingUsd> daily ceiling. Alert only — generation is not blocked.",
  "popup100": [
    "100% of daily spend ceiling reached (alert only)",
    "Total recorded daily spend has reached <totalSpendUsd> of the <dailyCeilingUsd> daily ceiling (resets at midnight <workspaceTimezone>). Alert only — generation is not blocked. Unpriced, absent-token, malformed-usage, and timed-out calls are not included in this total.",
    "Dismiss"
  ]
} as const;

export const batchCopy = {
  "adopted": "Configuration updated. Remaining queued items will run with the updated settings; your existing consent for <endpointOrigin> still applies.",
  "consent": [
    "Batch paused — consent required",
    "Your configuration changed while items were queued. Completed items (<completedCount>) were saved. Review and confirm outbound data consent for <endpointOrigin> to resume the remaining <remainingCount> queued items, or cancel them.",
    "Review consent and resume",
    "Cancel remaining items"
  ],
  "pin": [
    "Batch paused — revalidate selection",
    "Your configuration revision changed while items were queued. Completed items (<completedCount>) were saved. Revalidate your pinned selection against the new revision to resume the remaining <remainingCount> queued items, or cancel them.",
    "Revalidate and resume",
    "Cancel remaining items"
  ],
  "credential": "Batch halted immediately because the configuration's credential was revoked, deleted, or replaced. No further items were sent; <completedCount> already-completed suggestions were kept.",
  "removed": "Batch halted immediately because workspace membership was removed and this private configuration was retired. No further items were sent; <completedCount> already-completed suggestions were kept.",
  "both": "Batch halted immediately because workspace membership was removed while a configuration edit was in progress (both causes recorded). No further items were sent; <completedCount> already-completed suggestions were kept.",
  "denied": "Batch halted immediately because the endpoint destination was denied by outbound security policy. No further items were sent; <completedCount> already-completed suggestions were kept.",
  "oversize": "Batch halted immediately because item \"<itemLabel>\" exceeded the 6 MiB request size limit (not sent). No subsequent items were sent; <completedCount> already-completed suggestions were kept.",
  "failed": "Batch halted after an item failed (<mappedErrorSummary>). No further items were sent; <completedCount> already-completed suggestions were kept."
} as const;
