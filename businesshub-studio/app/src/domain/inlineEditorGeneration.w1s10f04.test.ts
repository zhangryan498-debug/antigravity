/**
 * Retro finding W1-S10-F04 — inline editor generation (features.tsx ~1879-1942).
 *
 * How this is verified: vitest here has no DOM renderer (no jsdom, happy-dom
 * or testing-library), and the handler is an inline JSX closure. So:
 * - (a), (b) and the UI half of (c) are STATIC checks of the features.tsx
 *   source text, not runtime UI checks. Each one extracts the whole inline
 *   onClick handler (from `onClick={async () => {` through
 *   `setInlineAiBusy("")`) and every control mutates the RAW source before
 *   running the same extractor and predicate.
 * - The client half of (c) is a runtime test of generateSuggestion/requestJson.
 *   generateSuggestion and requestJson (cloudClient.ts) now take an AbortSignal.
 * Each confirmed part was `it.fails` in PR #12; the fix (W1-S10-F04 fix PR)
 * turns them into ordinary passing tests. Controls are unchanged.
 */
import { describe, expect, it } from "vitest";
import { CloudApiError, generateSuggestion, type CloudSession } from "./cloudClient";

const FS_MODULE = "node:fs";
/** The app tsconfig has no Node types; the path is relative to this file. */
async function loadFeatures(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ FS_MODULE)) as {
    readFileSync(path: URL, encoding: "utf8"): string;
  };
  return fs.readFileSync(new URL("../features.tsx", import.meta.url), "utf8");
}

const HANDLER_ENTRY = "onClick={async () => {";
const HANDLER_ANCHOR = "setInlineAiBusy(field);";
const HANDLER_EXIT = 'setInlineAiBusy("");';

/** Index just after the inline handler's `onClick={async () => {`. */
function handlerBodyStart(src: string): number {
  const anchor = src.indexOf(HANDLER_ANCHOR);
  const entry = src.lastIndexOf(HANDLER_ENTRY, anchor);
  if (anchor < 0 || entry < 0) throw new Error("inline handler not found");
  return entry + HANDLER_ENTRY.length;
}
/** The whole inline generation handler, entry through the finally block. */
function inlineHandler(src: string): string {
  const start = handlerBodyStart(src) - HANDLER_ENTRY.length;
  const end = src.indexOf(HANDLER_EXIT, src.indexOf(HANDLER_ANCHOR));
  if (end < 0) throw new Error("inline handler exit not found");
  return src.slice(start, end + HANDLER_EXIT.length);
}
/** The cloud generateSuggestion(...) call inside the handler. */
function generateCall(handler: string): string {
  const start = handler.indexOf("generateSuggestion(");
  const end = handler.indexOf('"inline"', start);
  if (start < 0 || end < 0) throw new Error("generateSuggestion call not found");
  return handler.slice(start, end);
}
function closeEditorBody(src: string): string {
  const start = src.indexOf("const closeEditor = () => {");
  if (start < 0) throw new Error("closeEditor not found");
  return src.slice(start, src.indexOf("};", start));
}
const insertAt = (src: string, index: number, text: string) =>
  `${src.slice(0, index)}${text}${src.slice(index)}`;

const passesUnsavedEdits = (call: string) =>
  /\b(curName|curCat|formEl|editFormRef|draft)\b/.test(call);
const clearsStaleError = (code: string) => /setError\(\s*(?:""|''|``)\s*\)/.test(code);
const wiresCancel = (code: string) => /AbortController|\bsignal\b/.test(code);
const abortsOnClose = (code: string) => /\.abort\(/.test(code);
const isAbortError = (err: unknown) =>
  !(err instanceof CloudApiError) &&
  typeof err === "object" &&
  err !== null &&
  (err as { name?: unknown }).name === "AbortError";

const session = {
  token: "t-demo",
  tenant: { id: "tenant-1", name: "Demo" },
} as unknown as CloudSession;
const abortError = () => new DOMException("Aborted", "AbortError");
async function generateWithAbortedFetch(makeError: () => unknown = abortError): Promise<unknown> {
  const fetchImpl = (async () => {
    throw makeError();
  }) as typeof fetch;
  try {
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
  } catch (err) {
    return err;
  }
  throw new Error("generateSuggestion resolved");
}

describe("W1-S10-F04 (a) unsaved edits", () => {
  it("W1-S10-F04 (a) setup: handler reads unsaved form values and calls generateSuggestion", async () => {
    const handler = inlineHandler(await loadFeatures());
    expect(handler).toContain("editFormRef.current");
    expect(handler).toContain("curName");
    expect(handler).toContain("generateSuggestion(");
  });

  it("W1-S10-F04 (a) confirmed: the cloud generateSuggestion call passes unsaved form values", async () => {
    expect(passesUnsavedEdits(generateCall(inlineHandler(await loadFeatures())))).toBe(true);
  });

  it("W1-S10-F04 (a) control: the check detects unsaved values injected into the raw source", async () => {
    const src = await loadFeatures();
    const target = 'target: { kind: "product", productId, field },';
    expect(src).toContain(target);
    const mutated = src.replace(target, `${target} draft: { name: curName, category: curCat },`);
    expect(passesUnsavedEdits(generateCall(inlineHandler(mutated)))).toBe(true);
    expect(passesUnsavedEdits(generateCall(inlineHandler(src)))).toBe(false);
  });
});

describe("W1-S10-F04 (b) stale error", () => {
  it("W1-S10-F04 (b) setup: the handler sets an error on failure", async () => {
    expect(inlineHandler(await loadFeatures())).toContain("setError(");
  });

  it("W1-S10-F04 (b) confirmed: the generation handler clears the earlier error", async () => {
    expect(clearsStaleError(inlineHandler(await loadFeatures()))).toBe(true);
  });

  it("W1-S10-F04 (b) control: the check detects a clear inserted at the handler entry in the raw source", async () => {
    const src = await loadFeatures();
    const mutated = insertAt(src, handlerBodyStart(src), '\nsetError("");');
    expect(clearsStaleError(inlineHandler(mutated))).toBe(true);
    expect(clearsStaleError(inlineHandler(src))).toBe(false);
  });
});

describe("W1-S10-F04 (c) cancellation", () => {
  it("W1-S10-F04 (c) setup: requestJson still turns a plain network failure into NETWORK_UNREACHABLE", async () => {
    const err = await generateWithAbortedFetch(() => new TypeError("Failed to fetch"));
    expect(err).toBeInstanceOf(CloudApiError);
    expect((err as CloudApiError).code).toBe("NETWORK_UNREACHABLE");
  });

  it("W1-S10-F04 (c) confirmed: an aborted generation surfaces as an AbortError", async () => {
    expect(isAbortError(await generateWithAbortedFetch())).toBe(true);
  });

  it("W1-S10-F04 (c) control: the predicate tells an AbortError from a CloudApiError", () => {
    expect(isAbortError(abortError())).toBe(true);
    expect(
      isAbortError(
        new CloudApiError({ statusCode: 0, code: "NETWORK_UNREACHABLE", message: "x", retryable: true }),
      ),
    ).toBe(false);
  });

  it("W1-S10-F04 (c) confirmed: the inline handler wires an AbortController or signal", async () => {
    expect(wiresCancel(inlineHandler(await loadFeatures()))).toBe(true);
  });

  it("W1-S10-F04 (c) confirmed: closeEditor aborts an in-flight generation", async () => {
    expect(abortsOnClose(closeEditorBody(await loadFeatures()))).toBe(true);
  });

  it("W1-S10-F04 (c) control: both checks detect cancel wiring inserted into the raw source", async () => {
    const src = await loadFeatures();
    const withHandler = insertAt(
      src,
      handlerBodyStart(src),
      "\nconst controller = new AbortController();",
    );
    expect(wiresCancel(inlineHandler(withHandler))).toBe(true);
    expect(wiresCancel(inlineHandler(src))).toBe(false);
    const close = "const closeEditor = () => {";
    const withClose = src.replace(close, `${close}\ninlineAbortRef.current?.abort();`);
    expect(abortsOnClose(closeEditorBody(withClose))).toBe(true);
    expect(abortsOnClose(closeEditorBody(src))).toBe(false);
  });
});
