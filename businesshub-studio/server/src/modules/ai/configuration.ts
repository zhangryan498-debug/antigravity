import { captureModelPrice, type ModelPrice } from "./providers.js";
import { z } from "zod";
import type { AiModelSelection } from "../../db/repository.js";
import type { TenantAiModelContext } from "./models.js";

// Hosts are selected by provider/region, never by a request or credential prefix.
const officialRoutes = [
  { provider: "openai", region: "global", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", modelEnv: "OPENAI_MODEL", baseEnv: "OPENAI_BASE_URL" },
  { provider: "anthropic", region: "global", baseUrl: "https://api.anthropic.com", model: "claude-3-5-haiku-latest", modelEnv: "ANTHROPIC_MODEL", baseEnv: "ANTHROPIC_BASE_URL" },
  { provider: "gemini", region: "global", baseUrl: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.5-flash", modelEnv: "GEMINI_MODEL", baseEnv: "GEMINI_BASE_URL" },
  { provider: "bailian", region: "cn-beijing", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen3.8-max", modelEnv: "BAILIAN_MODEL", baseEnv: "BAILIAN_BASE_URL" },
  { provider: "bailian", region: "ap-southeast-1", baseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", model: "qwen3.8-max", modelEnv: "BAILIAN_MODEL", baseEnv: "BAILIAN_BASE_URL" },
] as const;

export type QualifiedModelList = {
  provider: string;
  region: string;
  models: readonly (AiModelSelection & { price?: ModelPrice })[];
};

// No integration has the required qualification evidence yet. Do not infer
// eligibility from an adapter's default, configured key, or a discovery call.
const qualifiedModels: readonly QualifiedModelList[] = [];
export type AiRouteConfiguration = readonly (TenantAiModelContext & { baseUrl: string })[];
export type AiModelConfiguration = Readonly<Record<string, TenantAiModelContext & { baseUrl: string }>>;

export function readAiRouteConfiguration(env: Record<string, string | undefined>,
  catalog: readonly QualifiedModelList[] = qualifiedModels): AiRouteConfiguration {
  return officialRoutes.flatMap(route => {
    const configuredBase = env[route.baseEnv]?.trim();
    // Preserve explicit unsupported server hosts instead of silently replacing them.
    if (configuredBase && configuredBase.replace(/\/+$/, "") !== route.baseUrl) return [];
    return [{ provider: route.provider, region: route.region, baseUrl: route.baseUrl,
      serverModel: env[route.modelEnv]?.trim() || route.model,
      eligibleModels: route.provider === "bailian" ? [] :
        (catalog.find(item => item.provider === route.provider && item.region === route.region)?.models ?? [])
          .flatMap(({ modelId, displayName, price }) => {
            const applicable = captureModelPrice(price, route.provider, route.region, modelId);
            return applicable ? [{ modelId, displayName, price: applicable }] : [];
          }) }];
  });
}

export function configuredAiRoute(provider: string, region: string, catalog: readonly QualifiedModelList[] = qualifiedModels,
  routes: AiRouteConfiguration = readAiRouteConfiguration({}, catalog)) {
  return routes.find(item => item.provider === provider && item.region === region);
}

/** Pure startup assembly; only caller-supplied configuration is inspected. */
export function readAiModelConfiguration(
  env: Record<string, string | undefined>,
  catalog: readonly QualifiedModelList[] = qualifiedModels,
  routes: AiRouteConfiguration = readAiRouteConfiguration(env, catalog),
): AiModelConfiguration {
  const raw = env.AI_TENANT_ROUTES;
  if (raw === undefined) return {};
  const schema = z.record(z.string().min(1).max(200), z.object({
    provider: z.string().min(1).max(100), region: z.string().min(1).max(100),
  }).strict());
  let input: z.infer<typeof schema>;
  try {
    if (raw.length > 65_536) throw new Error();
    input = schema.parse(JSON.parse(raw));
  } catch {
    throw new Error("AI_CONFIGURATION_INVALID: Invalid tenant route configuration");
  }
  const contexts: Record<string, TenantAiModelContext & { baseUrl: string }> = Object.create(null);
  for (const [tenantId, selection] of Object.entries(input)) {
    const route = configuredAiRoute(selection.provider, selection.region, catalog, routes);
    if (route) contexts[tenantId] = route;
  }
  return contexts;
}

export function resolveTenantAiModelContext(configuration: AiModelConfiguration, tenantId: string): TenantAiModelContext | undefined {
  return Object.hasOwn(configuration, tenantId) ? configuration[tenantId] : undefined;
}
