/**
 * Retro finding W1-S10-F04 — inline editor generation (features.tsx ~1914).
 *
 * The handler is an inline JSX closure, and vitest here runs without a DOM
 * renderer, so parts (a) and (c) test the request that generateSuggestion
 * actually sends, and part (b) checks the handler's source text. Each
 * confirmed part is marked `it.fails` and has a control test proving the
 * assertion does detect the fixed behaviour.
 */
import { describe, expect, it } from "vitest";
import { generateSuggestion, type CloudSession } from "./cloudClient";

const session = {
  token: "t-demo",
  tenant: { id: "tenant-1", name: "Demo" },
} as unknown as CloudSession;

type Captured = { body: Record<string, unknown>; init: RequestInit };

async function captureGenerate(): Promise<Captured> {
  let captured: Captured | null = null;
  const fetchImpl = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    captured = {
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      init: init ?? {},
    };
    return new Response(
      JSON.stringify({ suggestion: { id: "s1", content: "x", generatedBy: "stub" } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
  // Same input shape the editor builds at features.tsx ~1905.
  await generateSuggestion(
    session,
    {
      target: { kind: "product", productId: "p1", field: "description" },
      provider: "auto",
      language: "zh-CN",
    },
    "",
    fetchImpl,
  );
  if (!captured) throw new Error("fetch was not called");
  return captured;
}

const UNSAVED_NAME = "未保存的新名称";
const carriesUnsavedEdit = (body: Record<string, unknown>) =>
  JSON.stringify(body).includes(UNSAVED_NAME);
const isCancellable = (init: RequestInit) => init.signal instanceof AbortSignal;

const FS_MODULE = "node:fs";
async function loadFeatures(): Promise<string> {
  // The app tsconfig has no Node types; vitest runs from the app folder.
  const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
    readFileSync(path: string, encoding: "utf8"): string;
  };
  return fs.readFileSync("src/features.tsx", "utf8");
}

function inlineHandler(src: string): string {
  const start = src.indexOf("setInlineAiBusy(field);");
  const end = src.indexOf('setInlineAiBusy("");', start);
  if (start < 0 || end < 0) throw new Error("inline handler not found");
  return src.slice(start, end);
}
const clearsStaleError = (handler: string) => handler.includes('setError("")');

describe("W1-S10-F04 inline editor generation", () => {
  it.fails("W1-S10-F04 (a) confirmed: cloud generation request carries unsaved form edits", async () => {
    const { body } = await captureGenerate();
    // The editor never puts the form's current name/category/text in the body.
    expect(Object.keys(body).sort()).toEqual(["language", "provider", "target"]);
    expect(carriesUnsavedEdit(body)).toBe(true);
  });

  it("W1-S10-F04 (a) control: the check detects a body that carries the edit", () => {
    expect(carriesUnsavedEdit({ target: {}, draft: { name: UNSAVED_NAME } })).toBe(true);
    expect(carriesUnsavedEdit({ target: { productId: "p1" } })).toBe(false);
  });

  it("W1-S10-F04 (b) setup: the handler sets an error on failure", async () => {
    expect(inlineHandler(await loadFeatures())).toContain("setError(");
  });

  it.fails("W1-S10-F04 (b) confirmed: a new generation clears the earlier error", async () => {
    expect(clearsStaleError(inlineHandler(await loadFeatures()))).toBe(true);
  });

  it("W1-S10-F04 (b) control: the check detects a handler that clears the error", async () => {
    const mutated = `setError("");\n${inlineHandler(await loadFeatures())}`;
    expect(clearsStaleError(mutated)).toBe(true);
  });

  it.fails("W1-S10-F04 (c) confirmed: the generation request can be cancelled", async () => {
    const { init } = await captureGenerate();
    expect(isCancellable(init)).toBe(true);
  });

  it("W1-S10-F04 (c) control: the check detects a request with an AbortSignal", () => {
    expect(isCancellable({ signal: new AbortController().signal })).toBe(true);
    expect(isCancellable({})).toBe(false);
  });
});
