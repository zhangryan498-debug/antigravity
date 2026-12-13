// Sweep #11 S11-F1: private custom endpoint settings - copy, client validation and
// in-memory config state. Strictly offline: this module never touches browser storage
// or the network. Client checks mirror the S11-B1 contract (server/src/contracts.ts,
// server/src/modules/ai/custom.ts @ 37e81aeb); the server stays authoritative.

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
  id: string;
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
