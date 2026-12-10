// A1r2 F2-S1 round 2, Role 1 item 4: mounted keyboard test for the model
// selector after an asynchronous load. Uses the test-only fixture page under
// e2e/fixtures. Every request outside the dev server's module graph, and any
// /api request, is aborted and recorded; the test requires zero.
import { expect, test, type Page } from "@playwright/test";

const pinnedA2 = {
  eligible: [
    { id: "a-1", label: "Model A1" },
    { id: "a-2", label: "Model A2" },
  ],
  effectiveDefault: { id: "a-1", label: "Model A1", source: "tenant" },
  rememberedModel: "a-2",
  rememberedUnavailable: null,
};

type FixtureWindow = Window & {
  __resolveModelLoad?: (data: unknown) => void;
  __reloadModels?: (data: unknown) => void;
};

const threeModels = (order: string[]) => ({
  ...pinnedA2,
  eligible: order.map((n) => ({ id: `a-${n}`, label: `Model A${n}` })),
});

async function mountLoadingThenPinned(page: Page, blocked: string[], data: unknown = pinnedA2) {
  const devOrigin = new URL(test.info().project.use.baseURL ?? "http://127.0.0.1:43179").origin;
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === devOrigin && !url.pathname.startsWith("/api")) return route.continue();
    blocked.push(url.href);
    return route.abort();
  });
  await page.goto("/e2e/fixtures/model-selector.html");
  const listbox = page.getByRole("listbox", { name: "[Model]" });
  // While loading the listbox has no options (zero height), so assert presence.
  await expect(listbox).toBeAttached();
  await expect(page.getByText("[Loading models]")).toBeVisible();
  await expect(page.getByTestId("request")).toHaveText("blocked");
  await page.waitForFunction(() => typeof (window as FixtureWindow).__resolveModelLoad === "function");
  await page.evaluate((resolved) => (window as FixtureWindow).__resolveModelLoad?.(resolved), data);
  await expect(page.getByRole("option", { name: "Model A2", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("request")).toHaveText('{"model":"a-2"}');
  await page.getByRole("button", { name: "Before selector" }).focus();
  await page.keyboard.press("Tab");
  await expect(listbox).toBeFocused();
  return listbox;
}

test.describe("A1r2 F2-S1 ModelSelector mounted keyboard", () => {
  test("R4 loading then pinned: Tab+Enter keeps A2, Home+Enter selects the default", async ({ page }) => {
    const blocked: string[] = [];
    const listbox = await mountLoadingThenPinned(page, blocked);
    const activeId = await listbox.getAttribute("aria-activedescendant");
    await expect(page.locator(`[id="${activeId}"]`)).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("Enter");
    await expect(page.getByTestId("request")).toHaveText('{"model":"a-2"}');

    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("request")).toHaveText("{}");
    await expect(page.getByRole("option", { name: "[Use tenant default: Model A1]" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(blocked).toEqual([]);
  });

  test("R4 arrow navigation from the loaded pin is kept until Enter", async ({ page }) => {
    const blocked: string[] = [];
    await mountLoadingThenPinned(page, blocked);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("request")).toHaveText('{"model":"a-1"}');
    expect(blocked).toEqual([]);
  });

  test("R4b a same-context reorder keeps the navigated model: A1 stays active, Enter sends a-1", async ({ page }) => {
    const blocked: string[] = [];
    const listbox = await mountLoadingThenPinned(page, blocked, threeModels(["1", "2", "3"]));
    const activeText = async () => {
      const id = await listbox.getAttribute("aria-activedescendant");
      return page.locator(`[id="${id}"]`).innerText();
    };
    await page.keyboard.press("ArrowUp");
    expect(await activeText()).toBe("Model A1");

    await page.evaluate((data) => (window as FixtureWindow).__reloadModels?.(data), threeModels(["3", "2", "1"]));
    await expect(page.getByRole("option").nth(1)).toHaveText("Model A3");
    await expect(listbox).toBeFocused();
    expect(await activeText()).toBe("Model A1");

    await page.keyboard.press("Enter");
    await expect(page.getByTestId("request")).toHaveText('{"model":"a-1"}');
    expect(blocked).toEqual([]);
  });
});
