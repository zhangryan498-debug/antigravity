import type { CliId } from "./cliContract";

export interface CatalogEntry {
  readonly cli: CliId;
  readonly displayName: string;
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

const names = {
  codex: "Codex", antigravity: "Antigravity", "claude-code": "Claude Code", workbuddy: "Workbuddy",
  qoder: "Qoder", "kimi-code": "Kimi Code", opencode: "OpenCode", "command-code": "Command Code", hermes: "Hermes",
} as const satisfies Record<CliId, string>;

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

export const cliCatalog: readonly CatalogEntry[] = Object.freeze((Object.keys(names) as CliId[]).map(cli => {
  const entry = { cli, displayName: names[cli], ...blocked };
  return Object.freeze(cli === "codex" ? { ...entry, scopedException } : entry);
}));
