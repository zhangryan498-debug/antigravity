// S11-F3a Slice 2: Reusable offline Playwright route fixture for Slice 1
// custom policy, alerts and config reads. Specs independently mock auth, official
// `/ai/models`, generation POSTs, and external-request guards.

import type { Page, Route } from "@playwright/test";

export type CustomProtocol =
  | "openai-compatible"
  | "anthropic-messages"
  | "gemini-generate-content";

export type CustomReasoningEffort = "low" | "medium" | "high";

export interface CustomPriceRow {
  model: string;
  inputUsdPerMillion: number | null;
  outputUsdPerMillion: number | null;
}

export interface CustomMaskedConfig {
  configRef: string;
  revision: number;
  name: string;
  protocol: CustomProtocol;
  baseUrl: string;
  hasCredential: boolean;
  inactive: boolean;
  consentCategories: Array<"products" | "site">;
  defaultModelId: string | null;
  supportsReasoningEffort: boolean;
  reasoningEffort: CustomReasoningEffort | null;
  presetModels: string[];
  prices: CustomPriceRow[];
  pin: { model_id: string; reasoning_effort?: CustomReasoningEffort | null } | null;
}

export interface S11F3aCustomOptions {
  enabled?: boolean;
  role?: "admin" | "editor";
  spend?: { micros: number; day?: string; fail?: boolean; hold?: Promise<void> };
  configRef?: string;
  revision?: number;
  config?: Partial<Omit<CustomMaskedConfig, "configRef" | "revision">>;
}

export interface S11F3aCustomReads {
  alerts: number;
  policy: number;
  list: number;
  detail: number;
}

export interface S11F3aCustomFixture {
  readonly configRef: string;
  readonly defaultModelId: string | null;
  readonly presetModels: readonly string[];
  readonly reads: S11F3aCustomReads;
  getRevision(): number;
  isEnabled(): boolean;
  isRevoked(): boolean;
  getConfig(): CustomMaskedConfig | null;
  setOptIn(enabled: boolean): void;
  bumpRevision(
    patch?: Partial<Omit<CustomMaskedConfig, "configRef" | "revision">>,
  ): number;
  revoke(): void;
  dispose(): Promise<void>;
}

const DEFAULT_CONFIG_REF = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const POLICY_PATTERN = "**/api/v1/tenants/*/ai/custom-policy";
const LIST_PATTERN = "**/api/v1/tenants/*/ai/custom-configs";
const DETAIL_PATTERN = /\/api\/v1\/tenants\/[^/]+\/ai\/custom-configs\/([^/]+)\/(\d+)$/;

function jsonFulfill(status: number, body: unknown): Parameters<Route["fulfill"]>[0] {
  return {
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  };
}

function errorFulfill(
  status: number,
  code: string,
  message: string,
): Parameters<Route["fulfill"]>[0] {
  return jsonFulfill(status, { error: { code, message } });
}

export async function installS11F3aCustomRoutes(
  page: Page,
  options: S11F3aCustomOptions = {},
): Promise<S11F3aCustomFixture> {
  const configRef = options.configRef ?? DEFAULT_CONFIG_REF;
  if (!/^[a-f0-9]{32}$/.test(configRef)) {
    throw new Error(`Invalid configRef "${configRef}": expected 32 lowercase hex characters.`);
  }

  let enabled = options.enabled ?? true;
  let revoked = false;
  let config: CustomMaskedConfig = {
    configRef,
    revision: options.revision ?? 1,
    name: "Private fixture",
    protocol: "openai-compatible",
    baseUrl: "https://models.example.com/v1",
    hasCredential: true,
    inactive: false,
    consentCategories: ["products", "site"],
    defaultModelId: "custom-alpha",
    supportsReasoningEffort: true,
    reasoningEffort: "medium",
    presetModels: ["custom-alpha", "custom-beta"],
    prices: [],
    pin: null,
    ...options.config,
  };

  const reads: S11F3aCustomReads = {
    alerts: 0,
    policy: 0,
    list: 0,
    detail: 0,
  };

  const handlePolicy = async (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    reads.policy += 1;
    return route.fulfill(
      jsonFulfill(200, {
        enabled,
        timezone: null,
        ceilingMicros: null,
      }),
    );
  };

  const handleList = async (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    reads.list += 1;
    if (!enabled || revoked) {
      return route.fulfill(jsonFulfill(200, { rows: [] }));
    }
    return route.fulfill(
      jsonFulfill(200, {
        rows: [
          {
            config_ref: config.configRef,
            name: config.name,
            revision: config.revision,
          },
        ],
      }),
    );
  };

  const handleDetail = async (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    reads.detail += 1;
    const match = DETAIL_PATTERN.exec(new URL(route.request().url()).pathname);
    const requestedRef = match?.[1];
    const requestedRevision = match ? Number(match[2]) : NaN;
    if (
      !enabled ||
      revoked ||
      requestedRef !== config.configRef ||
      requestedRevision !== config.revision
    ) {
      return route.fulfill(
        errorFulfill(404, "CONFIG_UNAVAILABLE", "Custom configuration is unavailable."),
      );
    }
    return route.fulfill(jsonFulfill(200, config));
  };

  const alertsPattern = "**/api/v1/tenants/*/ai/custom-alerts**";
  const handleAlerts = async (route: Route) => {
    reads.alerts++;
    const request = route.request();
    if (request.method() !== "GET" || !request.url().endsWith("/ai/custom-alerts")) {
      throw Error("Expected a query-free GET for spend alerts");
    }
    const spend = options.spend;
    await spend?.hold;
    if (spend?.fail) return route.fulfill(errorFulfill(503, "UNAVAILABLE", "Private fixture error"));
    const localDay = spend?.day ?? "2026-12-14";
    const totalUsdMicros = spend?.micros ?? 0;
    const alerts = [80, 100].filter(n => totalUsdMicros >= n * 100000)
      .map(threshold => ({ threshold, localDay, totalUsdMicros }));
    return route.fulfill(jsonFulfill(200, { enabled, timezone: "UTC", ceilingMicros: 10000000, localDay, alerts }));
  };
  await page.route(alertsPattern, handleAlerts);
  await page.route(POLICY_PATTERN, handlePolicy);
  await page.route(LIST_PATTERN, handleList);
  await page.route(DETAIL_PATTERN, handleDetail);

  return {
    configRef,
    get defaultModelId() {
      return revoked ? null : config.defaultModelId;
    },
    get presetModels() {
      return revoked ? [] : [...config.presetModels];
    },
    reads,
    getRevision: () => config.revision,
    isEnabled: () => enabled,
    isRevoked: () => revoked,
    getConfig: () => (revoked ? null : { ...config, presetModels: [...config.presetModels], prices: [...config.prices], consentCategories: [...config.consentCategories] }),
    setOptIn(nextEnabled: boolean) {
      enabled = nextEnabled;
    },
    bumpRevision(patch = {}) {
      revoked = false;
      config = {
        ...config,
        ...patch,
        configRef,
        revision: config.revision + 1,
      };
      return config.revision;
    },
    revoke() {
      revoked = true;
    },
    async dispose() {
      await page.unroute(alertsPattern, handleAlerts);
      await page.unroute(DETAIL_PATTERN, handleDetail);
      await page.unroute(LIST_PATTERN, handleList);
      await page.unroute(POLICY_PATTERN, handlePolicy);
    },
  };
}
