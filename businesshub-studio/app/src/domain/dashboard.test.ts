import { describe, expect, it } from "vitest";
import { buildOverview, relativeTime } from "../App";
import { createSeed } from "./seed";
import type { Product, StudioState } from "./model";

const NOW = Date.parse("2026-11-21T12:00:00.000Z");
const ready = (id: string, patch: Partial<Product> = {}): Product => ({
  id,
  name: `Item ${id}`,
  sku: `SKU-${id}`,
  category: "Home",
  priceCents: 1000,
  stock: 20,
  description: "描述",
  seoTitle: "标题",
  status: "ready",
  palette: "sand",
  updatedAt: new Date(NOW - 60_000).toISOString(),
  ...patch,
});

function stateWith(products: Product[], patch: Partial<StudioState> = {}): StudioState {
  const seed = createSeed();
  return {
    ...seed,
    products,
    tasks: [],
    runs: [],
    releases: [],
    site: { ...seed.site, generated: false, productIds: [] },
    ...patch,
  };
}

describe("buildOverview · 总览指标诚实化", () => {
  it("种子数据下的计数与注入口径来自真实状态", () => {
    const data = buildOverview(createSeed(), NOW);
    const byId = Object.fromEntries(data.metrics.map((m) => [m.id, m]));
    expect(byId.products.value).toBe("5");
    expect(byId.products.note).toBe("1 件待审核");
    expect(byId.tasks.value).toBe("2");
    expect(byId.tasks.note).toBe("1 项高优先级");
    expect(byId.runs.value).toBe("0");
    expect(byId.health.value).not.toBe("92");
  });

  it("健康度等于四个组成按权重求和，并给出算式", () => {
    const data = buildOverview(createSeed(), NOW);
    expect(data.health).not.toBeNull();
    const health = data.health!;
    const expected = Math.round(
      health.components.reduce((sum, c) => sum + (c.value * c.weight) / 100, 0),
    );
    expect(health.score).toBe(expected);
    expect(health.components.map((c) => c.weight)).toEqual([30, 30, 20, 20]);
    expect(health.formula).toContain("×30%");
    expect(health.components.every((c) => c.basis.length > 0)).toBe(true);
  });

  it("全部商品已审核、内容齐全、库存充足且有有效草稿时得满分", () => {
    const products = [ready("a"), ready("b"), ready("c")];
    const state = stateWith(products, {
      site: { ...createSeed().site, generated: true, productIds: ["a", "b", "c"] },
    });
    const data = buildOverview(state, NOW);
    expect(data.health!.score).toBe(100);
    expect(data.health!.status).toBe("状态良好");
  });

  it("低库存拉低库存健康并在建议里给出真实件数", () => {
    const products = [ready("a"), ready("b"), ready("c", { stock: 4 })];
    const state = stateWith(products, {
      site: { ...createSeed().site, generated: true, productIds: ["a", "b", "c"] },
    });
    const data = buildOverview(state, NOW);
    const stock = data.health!.components.find((c) => c.key === "stock")!;
    expect(stock.value).toBe(67);
    expect(stock.basis).toContain("1 件低于 10 件库存");
    expect(data.health!.score).toBeLessThan(100);
  });

  it("草稿关联商品失效时站点草稿项降为 50 分并提示重新生成", () => {
    const products = [ready("a"), ready("b", { status: "review" })];
    const state = stateWith(products, {
      site: { ...createSeed().site, generated: true, productIds: ["a", "b"] },
    });
    const data = buildOverview(state, NOW);
    const draft = data.health!.components.find((c) => c.key === "draft")!;
    expect(draft.value).toBe(50);
    expect(data.suggestion!.target).toBe("site");
  });

  it("没有商品时不给健康度分数，改为空态口径", () => {
    const data = buildOverview(stateWith([]), NOW);
    expect(data.hasProducts).toBe(false);
    expect(data.health).toBeNull();
    expect(data.metrics.find((m) => m.id === "health")!.value).toBe("—");
    expect(data.metrics.find((m) => m.id === "health")!.note).toBe("缺少商品数据");
    expect(data.activity).toEqual([]);
  });

  it("上手进度按真实状态推导，待接入步骤不计入分母", () => {
    const base = stateWith([ready("a")]);
    expect(buildOverview(base, NOW).progress).toEqual({ done: 1, total: 3, percent: 33 });
    const withDraft = {
      ...base,
      site: { ...base.site, generated: true, productIds: ["a"] },
    };
    expect(buildOverview(withDraft, NOW).progress.done).toBe(2);
    const withRun = {
      ...withDraft,
      runs: [
        { id: "r1", workflowId: "stock", title: "低库存检查", createdAt: new Date(NOW).toISOString(), createdTasks: 1 },
      ],
    };
    expect(buildOverview(withRun, NOW).progress).toEqual({ done: 3, total: 3, percent: 100 });
  });

  it("最近动态来自真实快照与运行记录，并按时间倒序", () => {
    const products = [ready("a")];
    const state = stateWith(products, {
      releases: [
        {
          id: "rel-1",
          version: 1,
          createdAt: new Date(NOW - 30_000).toISOString(),
          site: { ...createSeed().site, generated: true, productIds: ["a"] },
          products,
        },
      ],
      runs: [
        { id: "r1", workflowId: "stock", title: "低库存检查", createdAt: new Date(NOW - 10_000).toISOString(), createdTasks: 2 },
      ],
    });
    const data = buildOverview(state, NOW);
    expect(data.activity[0].title).toBe("自动化运行：低库存检查");
    expect(data.activity[0].detail).toBe("新建 2 项任务");
    expect(data.activity.some((a) => a.title === "本地快照 #1")).toBe(true);
  });

  it("不再输出伪造趋势与线上性能字样", () => {
    const text = JSON.stringify(buildOverview(createSeed(), NOW));
    expect(text).not.toContain("+4.8%");
    expect(text).not.toContain("较上周");
    expect(text).not.toContain("性能");
    expect(text).not.toContain("可访问性");
    expect(text).not.toContain("在线");
  });

  it("relativeTime 给出可读相对时间", () => {
    expect(relativeTime(NOW - 5_000, NOW)).toBe("刚刚");
    expect(relativeTime(NOW - 5 * 60_000, NOW)).toBe("5 分钟前");
    expect(relativeTime(NOW - 3 * 3_600_000, NOW)).toBe("3 小时前");
    expect(relativeTime(NOW - 3 * 86_400_000, NOW)).toMatch(/\d{2}:\d{2}/);
  });
});
