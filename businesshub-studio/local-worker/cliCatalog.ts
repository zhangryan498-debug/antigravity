import type { CliId } from "./cliContract";

export interface CatalogEntry {
  readonly cli: CliId;
  readonly models: readonly string[];
  readonly defaultEfforts: readonly string[];
  readonly perModelEfforts: Readonly<Record<string, readonly string[]>>;
  readonly nativeInvokeSupported: boolean;
  readonly nativeQuotaSupported: boolean;
  readonly scopedException?: {
    readonly authority: "Q13(b)";
    readonly scope: "sweep11-cli-slices-only";
    readonly standingHoldUnchanged: "r4:L274";
  };
}

const ids = [
  "codex", "antigravity", "claude-code", "workbuddy", "qoder",
  "kimi-code", "opencode", "command-code", "hermes",
] as const satisfies readonly CliId[];

const blocked = Object.freeze({
  models: Object.freeze([]),
  defaultEfforts: Object.freeze([]),
  perModelEfforts: Object.freeze({}),
  nativeInvokeSupported: false,
  nativeQuotaSupported: false,
});

const scopedException = Object.freeze({
  authority: "Q13(b)",
  scope: "sweep11-cli-slices-only",
  standingHoldUnchanged: "r4:L274",
} as const);

export const cliCatalog: readonly CatalogEntry[] = Object.freeze(ids.map(cli =>
  Object.freeze(cli === "codex" ? { cli, ...blocked, scopedException } : { cli, ...blocked })
));
