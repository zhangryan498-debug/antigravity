import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MODEL_SELECTOR_PLACEHOLDER_COPY as copy, ModelSelector } from "../ModelSelector";
import {
  DEFAULT_VALUE,
  deriveSelectorView,
  enterContext,
  initialSelectorState,
  loadFailed,
  loadSucceeded,
  lockBatch,
  reloadCurrent,
  selectModel,
  selectorKey,
  type ModelContext,
  type ModelSelectorServerState,
  type SelectorState,
  type SelectorView,
} from "./modelSelector";

const ctx: ModelContext = { userId: "user-1", tenantId: "tenant-1", provider: "provider-x", region: "region-1" };
const opt = (id: string) => ({ id, label: `Label ${id}` });
const server = (over: Partial<ModelSelectorServerState> = {}): ModelSelectorServerState => ({
  eligible: [opt("m-1"), opt("m-2")],
  effectiveDefault: { ...opt("m-1"), source: "tenant" },
  rememberedModel: null,
  rememberedUnavailable: null,
  ...over,
});

function loaded(data: ModelSelectorServerState, mode: "cloud" | "cli" = "cloud"): SelectorState {
  const step = enterContext(initialSelectorState(mode), ctx);
  const effect = step.effects[0];
  return effect ? loadSucceeded(step.state, effect.token, data) : step.state;
}

const render = (view: SelectorView) =>
  renderToStaticMarkup(createElement(ModelSelector, { view, onSelect: () => undefined }));

function attr(html: string, name: string): string {
  const match = new RegExp(`${name}="([^"]*)"`).exec(html);
  if (!match?.[1]) throw new Error(`missing ${name}`);
  return match[1];
}

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchSpy = vi.fn(() => Promise.reject(new Error("network is disabled in unit tests")));
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

describe("A1r2 F2-S1 ModelSelector component", () => {
  it("9 is a labelled listbox in the Tab order with the selection as active option", () => {
    const html = render(deriveSelectorView(loaded(server({ rememberedModel: "m-2" }))));
    expect(html).toContain('role="listbox"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain(`<span id="${attr(html, "aria-labelledby")}">${copy.label}</span>`);
    const activeId = attr(html, "aria-activedescendant");
    expect(html).toContain(`id="${activeId}" role="option" aria-selected="true"`);
    expect(html).toContain(">Label m-2</li>");
    expect(html).toContain(`>${copy.useDefault("Label m-1")}</li>`);
    expect(html).toContain(`id="${attr(html, "aria-describedby")}" role="status"`);
  });

  it("9 Tab passes through; arrows, Home/End move; Enter and Space commit", () => {
    const view = deriveSelectorView(loaded(server()));
    expect(selectorKey(view, 0, "Tab")).toEqual({ activeIndex: 0, commit: null, handled: false });
    expect(selectorKey(view, 0, "ArrowDown")).toEqual({ activeIndex: 1, commit: null, handled: true });
    expect(selectorKey(view, 2, "ArrowDown").activeIndex).toBe(2);
    expect(selectorKey(view, 1, "ArrowUp").activeIndex).toBe(0);
    expect(selectorKey(view, 0, "ArrowUp").activeIndex).toBe(0);
    expect(selectorKey(view, 1, "End").activeIndex).toBe(2);
    expect(selectorKey(view, 2, "Home").activeIndex).toBe(0);
    expect(selectorKey(view, 2, "Enter")).toEqual({ activeIndex: 2, commit: "m-2", handled: true });
    expect(selectorKey(view, 0, " ").commit).toBe(DEFAULT_VALUE);
  });

  it("9 keyboard commit drives the form selection and request", () => {
    let state = loaded(server());
    let index = 0;
    for (const key of ["ArrowDown", "ArrowDown", "Enter"]) {
      const result = selectorKey(deriveSelectorView(state), index, key);
      index = result.activeIndex;
      if (result.commit !== null) state = selectModel(state, result.commit);
    }
    expect(deriveSelectorView(state).request).toEqual({ model: "m-2" });
  });

  it("9 disabled selector ignores keys and marks itself disabled", () => {
    const view = deriveSelectorView(lockBatch(loaded(server()), "m-2"));
    expect(selectorKey(view, 0, "ArrowDown").handled).toBe(false);
    expect(selectorKey(view, 0, "Enter").commit).toBeNull();
    const html = render(view);
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain(copy.locked("Label m-2"));
  });

  it("4 and 7 status text names the unavailable model and the clear notice", () => {
    const stale = loaded(server({
      rememberedUnavailable: { id: "m-old", lastLabel: "Old model", rememberedUnavailable: true },
    }));
    const html = render(deriveSelectorView(stale));
    expect(html).toContain(copy.unavailable("Old model"));
    expect(html).not.toContain(">Old model</li>");
    // D4-12 is a list-failure notice: a healthy (HTTP 200) reset never shows it.
    const reset = render(deriveSelectorView(selectModel(stale, DEFAULT_VALUE)));
    expect(reset).not.toContain(copy.clearsRemembered("Label m-1"));
    const pinned = loaded(server({ rememberedModel: "m-2" }));
    expect(render(deriveSelectorView(selectModel(pinned, DEFAULT_VALUE)))).not.toContain(copy.clearsRemembered("Label m-1"));
    // After a failed reload with a known default, the default reset shows D4-12.
    const reload = reloadCurrent(pinned, ctx);
    const token = reload.effects[0]?.token;
    if (!token) throw new Error("missing reload token");
    const failedView = deriveSelectorView(selectModel(loadFailed(reload.state, token), DEFAULT_VALUE));
    expect(failedView.status).toBe("error");
    expect(render(failedView)).toContain(copy.clearsRemembered("Label m-1"));
  });

  it("2 D4-02B shows while the default option is listed and the effective default is eligible", () => {
    const eff = { ...copy, effectiveDefault: (model: string) => `EFF:${model}` };
    const renderEff = (view: SelectorView) =>
      renderToStaticMarkup(createElement(ModelSelector, { view, onSelect: () => undefined, copy: eff }));
    const pinned = deriveSelectorView(loaded(server({ rememberedModel: "m-2" })));
    expect(pinned.selectedValue).toBe("m-2");
    const html = renderEff(pinned);
    expect(html).toContain(`>${copy.useDefault("Label m-1")}</li>`);
    expect(html).toContain("<p>EFF:Label m-1</p>");
    expect(renderEff(deriveSelectorView(loaded(server())))).toContain("<p>EFF:Label m-1</p>");
    expect(renderEff(deriveSelectorView(loaded(server({ eligible: [] }))))).not.toContain("EFF:");
    const gone = deriveSelectorView(
      loaded(server({ eligible: [opt("m-2")], effectiveDefault: { ...opt("m-9"), source: "tenant" } })),
    );
    expect(gone.blockedBy).toBe("default-unavailable");
    expect(renderEff(gone)).not.toContain("EFF:");
  });

  it("5 sole model and empty list messages", () => {
    expect(render(deriveSelectorView(loaded(server({ eligible: [opt("m-1")] }))))).toContain(
      copy.soleModel("Label m-1"),
    );
    expect(render(deriveSelectorView(loaded(server({ eligible: [] }))))).toContain(copy.empty);
  });

  it("8 CLI mode renders nothing", () => {
    expect(render(deriveSelectorView(loaded(server(), "cli")))).toBe("");
  });
});
