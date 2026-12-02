import type { AppEnv, ServerOptions } from "./app.js";
import { readAiModelConfiguration } from "./modules/ai/configuration.js";

export function readAiStartupConfig(env: NodeJS.ProcessEnv): Pick<ServerOptions, "aiModelConfiguration"> {
  return { aiModelConfiguration: readAiModelConfiguration(env) };
}

function positiveSafeInteger(raw: string | undefined): number | undefined {
  const text = raw?.trim();
  if (!text || !/^\d+$/.test(text)) return undefined;
  const value = Number(text);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export function readRateLimitConfig(
  env: NodeJS.ProcessEnv,
  appEnv: AppEnv,
): Pick<ServerOptions, "rateLimitPerMinute" | "authRateLimitPerMinute"> {
  // Production keeps the server's defaults regardless of test/development overrides.
  if (appEnv === "production") return {};
  return {
    rateLimitPerMinute: positiveSafeInteger(env.RATE_LIMIT_PER_MINUTE),
    authRateLimitPerMinute: positiveSafeInteger(env.AUTH_RATE_LIMIT_PER_MINUTE),
  };
}
