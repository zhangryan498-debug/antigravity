import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { workspaceResponseSchema } from "../src/contracts.js";

// U-A1 CANDIDATE-ONLY server suite. workspaceResponseSchema was introduced
// AFTER locked baseline 5aec980, so this file is NOT part of the fail-before
// copy: copying it to the baseline would fail on an absent export, which the
// acceptance forbids. It consumes the SAME checked-in workspace-cases.json
// bytes as the client suites and is reported as post-baseline envelope
// coverage, not as baseline behavioral evidence. The baseline-compatible
// behavioral server proof lives in contract-v1.test.ts.

const FIX = fileURLToPath(new URL("../../fixtures/contract/v1/", import.meta.url));
const load = <T>(name: string): T => JSON.parse(readFileSync(join(FIX, name), "utf8")) as T;
const baseState = load<Record<string, unknown>>("base-state.json");

type StateCase = { id: string; path: string; value?: unknown; remove?: boolean; valid: boolean };
type WsCase = { id: string; kind: "read" | "write"; expectedTenantId: string; client: { ok: boolean; reason?: string }; server: { ok: boolean }; payload: Record<string, unknown> };
const stateCases = load<StateCase[]>("state-cases.json");
const wsCases = load<WsCase[]>("workspace-cases.json");

const clone = <T>(v: T): T => structuredClone(v);
function setPath(obj: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split(".");
  let cur: Record<string, unknown> = obj;
  for (const key of keys.slice(0, -1)) cur = cur[key] as Record<string, unknown>;
  cur[keys[keys.length - 1]] = value;
}
function removePath(obj: Record<string, unknown>, path: string): void {
  const keys = path.split(".");
  let cur: Record<string, unknown> = obj;
  for (const key of keys.slice(0, -1)) cur = cur[key] as Record<string, unknown>;
  delete cur[keys[keys.length - 1]];
}
function applyStateCase(c: StateCase): Record<string, unknown> {
  const state = clone(baseState);
  if (c.remove) removePath(state, c.path);
  else setPath(state, c.path, clone(c.value));
  return state;
}
function resolveWsPayload(c: WsCase): Record<string, unknown> {
  const payload = clone(c.payload);
  const state = payload.state;
  if (state === "@base") payload.state = clone(baseState);
  else if (state && typeof state === "object" && "fromCase" in (state as Record<string, unknown>)) {
    const ref = state as { fromCase: string };
    const sc = stateCases.find(x => x.id === ref.fromCase);
    if (!sc) throw new Error(`unknown state case ${ref.fromCase}`);
    payload.state = applyStateCase(sc);
  }
  return payload;
}

describe("U-A1 shared workspace envelope cases (candidate-only server schema)", () => {
  for (const c of wsCases) {
    it(`${c.id}: server workspaceResponseSchema ${c.server.ok ? "accepts" : "rejects"}`, () => {
      expect(workspaceResponseSchema.safeParse(resolveWsPayload(c)).success).toBe(c.server.ok);
    });
  }
});