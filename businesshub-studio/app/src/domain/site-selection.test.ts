import { describe, expect, it } from "vitest";
import { createSeed } from "./seed";
import { createRelease, generateSite } from "./store";
import type { Product, StudioState } from "./model";

const readyProduct = (id: string, index: number): Product => ({
  id,
  name: `Selection Item ${index}`,
  sku: `SEL-${index}`,
  category: "Home",
  priceCents: 1000 + index * 100,
  stock: 20,
  description: "A product used by the site selection tests.",
  seoTitle: `Selection Item ${index} | Atelier Noma`,
  status: "ready",
  palette: (["sand", "sage", "clay", "stone"] as const)[index % 4],
  updatedAt: new Date().toISOString(),
});

function stateWithReady(count: number): StudioState {
  const seed = createSeed();
  const extras = Array.from({ length: count }, (_, i) => readyProduct(`p-extra-${i}`, i));
  return {
    ...seed,
    products: [...extras, ...seed.products],
    site: { ...seed.site, generated: false, productIds: [] },
    releases: [],
    tasks: [],
  };
}

const readyIds = (state: StudioState) =>
  state.products.filter((p) => p.status === "ready").map((p) => p.id);

const draftFields = (state: StudioState) => ({
  ...state.site,
  productIds: [] as string[],
});

describe("generateSite · 站点商品选择", () => {
  it("全量选择：5 件已审核商品全部进入草稿", () => {
    const state = stateWithReady(2);
    const ids = readyIds(state);
    expect(ids).toHaveLength(5);
    const next = generateSite(state, { ...draftFields(state), productIds: ids });
    expect(next.site.productIds).toEqual(ids);
    expect(next.site.generated).toBe(true);
  });

  it("子集选择：只保留被选中的商品，且保持商品顺序", () => {
    const state = stateWithReady(2);
    const ids = readyIds(state);
    const next = generateSite(state, {
      ...draftFields(state),
      productIds: [ids[3], ids[1]],
    });
    expect(next.site.productIds).toEqual([ids[1], ids[3]]);
  });

  it("未知 id 被忽略", () => {
    const state = stateWithReady(2);
    const ids = readyIds(state);
    const next = generateSite(state, {
      ...draftFields(state),
      productIds: [ids[0], "p-does-not-exist"],
    });
    expect(next.site.productIds).toEqual([ids[0]]);
  });

  it("draft/review 商品不会误入，即使被显式选中", () => {
    const state = stateWithReady(2);
    const notReady = state.products.filter((p) => p.status !== "ready").map((p) => p.id);
    expect(notReady.length).toBeGreaterThan(0);
    const next = generateSite(state, {
      ...draftFields(state),
      productIds: [...notReady, readyIds(state)[0]],
    });
    expect(next.site.productIds).toEqual([readyIds(state)[0]]);
  });

  it("未传选择时保持旧行为：全部已审核商品上站（兼容既有调用）", () => {
    const state = stateWithReady(2);
    const next = generateSite(state, { ...draftFields(state), productIds: [] });
    expect(next.site.productIds).toEqual(readyIds(state));
  });

  it("无已审核商品时拒绝生成草稿", () => {
    const seed = createSeed();
    const noneReady: StudioState = {
      ...seed,
      products: seed.products.map((p) => ({ ...p, status: "draft" as const })),
      site: { ...seed.site, generated: false, productIds: [] },
      tasks: [],
    };
    expect(() =>
      generateSite(noneReady, { ...draftFields(noneReady), productIds: [] }),
    ).toThrow(/至少选择一件已审核商品/);
  });

  it("同一模板重复生成只保留一条审核任务", () => {
    const state = stateWithReady(2);
    const ids = readyIds(state);
    const first = generateSite(state, { ...draftFields(state), productIds: ids });
    const second = generateSite(first, { ...draftFields(first), productIds: ids });
    const siteTasks = second.tasks.filter((t) => t.source === "站点生成");
    expect(siteTasks).toHaveLength(1);
  });

  it("不修改传入的状态（不可变性）", () => {
    const state = stateWithReady(2);
    const snapshot = JSON.stringify(state);
    generateSite(state, { ...draftFields(state), productIds: readyIds(state) });
    expect(JSON.stringify(state)).toBe(snapshot);
  });

  it("生成后可保存快照，快照包含全部选中的商品", () => {
    const state = stateWithReady(2);
    const ids = readyIds(state);
    const generated = generateSite(state, { ...draftFields(state), productIds: ids });
    const released = createRelease(generated);
    expect(released.releases[0].products).toHaveLength(5);
    expect(released.releases[0].products.map((p) => p.id).sort()).toEqual([...ids].sort());
  });
});
