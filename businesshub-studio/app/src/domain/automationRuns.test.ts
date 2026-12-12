// O6 本地自动化运行记录与重试反馈（任务 #38）
// 规格：docs/businesshub-o6-automation-runbook.md §1/§3/§5/§7，夹具 F1–F6。
// 钉住：三类规则计数、dedupeKey 幂等、done/重开协同、50 条存储上限、
// 旧数据兼容、整批失败原子性与重试幂等、阈值同源、源状态不可变。
import { describe, expect, it, vi } from "vitest";
import { createSeed } from "./seed";
import { stateSchema } from "./model";
import {
  LOW_STOCK_THRESHOLD,
  RUNS_STORAGE_LIMIT,
  addTask,
  recordFailedRun,
  runWorkflow,
  stockRuleDescription,
  toggleWorkflow,
  transitionTask,
} from "./store";

const seed = () => createSeed();

describe("O6 三类规则与计数（F1/F3/F4，AC-O6-5）", () => {
  it("stock：种子命中 2 件，扫描 5、跳过 0、失败 0，记录含 taskIds 与结束时间", () => {
    const before = seed();
    const next = runWorkflow(before, "stock");
    expect(next.runs).toHaveLength(1);
    const run = next.runs[0];
    expect(run.createdTasks).toBe(2);
    expect(run.scannedCount).toBe(5);
    expect(run.dedupedCount).toBe(0);
    expect(run.failedCount).toBe(0);
    expect(run.status).toBe("success");
    expect(run.finishedAt).toBeDefined();
    expect(run.taskIds).toHaveLength(2);
    expect(next.tasks).toHaveLength(5);
    const titles = next.tasks.map((t) => t.title);
    expect(titles).toContain("补货：Form 01 Ceramic Set");
    expect(titles).toContain("补货：Moss Candle No. 3");
    for (const id of run.taskIds ?? []) {
      expect(next.tasks.some((t) => t.id === id)).toBe(true);
    }
  });

  it("content：种子命中 1 件（缺描述与 SEO 标题），扫描 5", () => {
    const next = runWorkflow(seed(), "content");
    expect(next.runs[0].createdTasks).toBe(1);
    expect(next.runs[0].scannedCount).toBe(5);
    expect(next.tasks.some((t) => t.title === "补全内容：Noma Linen Shirt")).toBe(
      true,
    );
  });

  it("readiness：暂停时返回原状态引用且不新增记录；启用后命中 1、扫描 1", () => {
    const before = seed();
    expect(runWorkflow(before, "readiness")).toBe(before);
    expect(before.runs).toHaveLength(0);
    const enabled = toggleWorkflow(before, "readiness");
    const next = runWorkflow(enabled, "readiness");
    expect(next.runs[0].createdTasks).toBe(1);
    expect(next.runs[0].scannedCount).toBe(1);
    expect(
      next.tasks.some(
        (t) =>
          t.dedupeKey === "readiness:site:site-default" && t.linkedSiteId === "site-default" &&
          t.title === "生成站点草稿并关联已审核商品",
      ),
    ).toBe(true);
  });

  it("F4a：站点未生成时重复跑 readiness → 新建 0、跳过 1，runId 不同", () => {
    const enabled = toggleWorkflow(seed(), "readiness");
    const first = runWorkflow(enabled, "readiness");
    const second = runWorkflow(first, "readiness");
    expect(second.runs[0].createdTasks).toBe(0);
    expect(second.runs[0].dedupedCount).toBe(1);
    expect(second.runs).toHaveLength(2);
    expect(second.runs[0].id).not.toBe(first.runs[0].id);
    expect(second.tasks).toHaveLength(first.tasks.length);
  });

  it("F4b：站点已生成且关联商品后再跑 readiness → 触发条件不命中，新建 0、跳过 0（规格 §1/§3 语义，歧义已上报）", () => {
    const enabled = toggleWorkflow(seed(), "readiness");
    const withSite = structuredClone(enabled);
    withSite.site.generated = true;
    withSite.site.productIds = ["p-tote"];
    const next = runWorkflow(withSite, "readiness");
    expect(next.runs[0].createdTasks).toBe(0);
    expect(next.runs[0].dedupedCount).toBe(0);
    expect(next.tasks).toHaveLength(withSite.tasks.length);
  });
});

describe("O6 幂等与任务状态协同（F2/F5，AC-O6-1）", () => {
  it("F2：重复跑 stock → 新建 0、跳过 2，任务数不变，每次独立记录", () => {
    const first = runWorkflow(seed(), "stock");
    const second = runWorkflow(first, "stock");
    expect(second.runs[0].createdTasks).toBe(0);
    expect(second.runs[0].dedupedCount).toBe(2);
    expect(second.tasks).toHaveLength(first.tasks.length);
    expect(second.runs).toHaveLength(2);
    expect(second.runs[0].id).not.toBe(first.runs[0].id);
  });

  it("done 不阻塞新一轮：两条 stock 任务完成后重跑 → 再新建 2", () => {
    let state = runWorkflow(seed(), "stock");
    const stockIds = state.tasks
      .filter((t) => t.dedupeKey?.startsWith("stock-"))
      .map((t) => t.id);
    for (const id of stockIds) {
      state = transitionTask(state, id, "advance");
      state = transitionTask(state, id, "advance");
    }
    const next = runWorkflow(state, "stock");
    expect(next.runs[0].createdTasks).toBe(2);
    expect(next.tasks).toHaveLength(state.tasks.length + 2);
  });

  it("F5：done → 显式重开回 todo → 重跑仍被活跃同键任务去重，每个键仅 1 条", () => {
    let state = runWorkflow(seed(), "stock");
    const id = state.tasks.find((t) => t.dedupeKey === "stock-p-ceramic")!.id;
    state = transitionTask(state, id, "advance");
    state = transitionTask(state, id, "advance");
    state = transitionTask(state, id, "reopen");
    const next = runWorkflow(state, "stock");
    expect(next.runs[0].createdTasks).toBe(0);
    expect(next.runs[0].dedupedCount).toBe(2);
    expect(
      next.tasks.filter((t) => t.dedupeKey === "stock-p-ceramic"),
    ).toHaveLength(1);
  });

  it("手动任务无 dedupeKey，不与自动化任务碰撞", () => {
    const withManual = addTask(seed(), { title: "手动盘点库存" });
    const next = runWorkflow(withManual, "stock");
    expect(next.runs[0].createdTasks).toBe(2);
    const manual = next.tasks.find((t) => t.title === "手动盘点库存");
    expect(manual).toBeDefined();
    expect(manual!.dedupeKey).toBeUndefined();
  });
});

describe("O6 阈值同源与边界（AC-O6-10）", () => {
  it("LOW_STOCK_THRESHOLD=10，展示文案与种子描述一致", () => {
    expect(LOW_STOCK_THRESHOLD).toBe(10);
    expect(stockRuleDescription()).toBe(
      "库存低于 10 时创建补货任务；不修改价格或库存。",
    );
    expect(stockRuleDescription()).toBe(seed().workflows[0].description);
  });

  it("边界：stock=9 命中、stock=10 不命中（判定为 < 阈值）", () => {
    const at9 = structuredClone(seed());
    at9.products.find((p) => p.id === "p-tote")!.stock = 9;
    expect(runWorkflow(at9, "stock").runs[0].createdTasks).toBe(3);
    const at10 = structuredClone(seed());
    at10.products.find((p) => p.id === "p-tote")!.stock = 10;
    expect(runWorkflow(at10, "stock").runs[0].createdTasks).toBe(2);
  });
});

describe("O6 存储上限与旧数据兼容（AC-O6-7/8）", () => {
  it("超过 50 条裁剪最旧，最新在前", () => {
    let state = seed();
    const firstId = runWorkflow(state, "stock").runs[0].id;
    for (let i = 0; i < 55; i += 1) state = runWorkflow(state, "stock");
    expect(state.runs).toHaveLength(RUNS_STORAGE_LIMIT);
    expect(state.runs.some((r) => r.id === firstId)).toBe(false);
    expect(state.runs[0].createdTasks).toBe(0);
    expect(state.runs[0].dedupedCount).toBe(2);
  });

  it("旧 5 字段 run 仍可解析，可选字段缺省为 undefined（不伪填）", () => {
    const legacy = {
      ...seed(),
      runs: [
        {
          id: "old-run-1",
          workflowId: "stock",
          title: "低库存检查",
          createdAt: new Date().toISOString(),
          createdTasks: 2,
        },
      ],
    };
    const parsed = stateSchema.safeParse(legacy);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      const run = parsed.data.runs[0];
      expect(run.status).toBeUndefined();
      expect(run.scannedCount).toBeUndefined();
      expect(run.dedupedCount).toBeUndefined();
      expect(run.failedCount).toBeUndefined();
      expect(run.taskIds).toBeUndefined();
      expect(run.finishedAt).toBeUndefined();
      expect(run.failedReason).toBeUndefined();
    }
  });
});

describe("O6 整批失败与重试（F6，AC-O6-4/11）", () => {
  it("recordFailedRun：0 任务写入、中文原因、failed 记录字段齐全", () => {
    const before = seed();
    const next = recordFailedRun(
      before,
      "stock",
      "浏览器存储不可用，本次运行未写入任何任务，请重试",
    );
    expect(next.tasks).toEqual(before.tasks);
    expect(next.runs).toHaveLength(1);
    const run = next.runs[0];
    expect(run.status).toBe("failed");
    expect(run.createdTasks).toBe(0);
    expect(run.taskIds).toEqual([]);
    expect(run.failedReason).toContain("浏览器存储不可用");
    expect(run.finishedAt).toBeDefined();
    expect(run.title).toBe("低库存检查");
  });

  it("recordFailedRun 同样裁剪到 50 条", () => {
    let state = seed();
    for (let i = 0; i < RUNS_STORAGE_LIMIT; i += 1)
      state = runWorkflow(state, "stock");
    const next = recordFailedRun(state, "stock", "存储失败");
    expect(next.runs).toHaveLength(RUNS_STORAGE_LIMIT);
    expect(next.runs[0].status).toBe("failed");
  });

  it("防御性捕获：规则异常 → 整批 failed、任务数不变、不泄漏原始异常；恢复后重试成功且 runId 不同", () => {
    const enabled = toggleWorkflow(seed(), "readiness");
    const spy = vi
      .spyOn(globalThis.crypto, "randomUUID")
      .mockImplementation(() => {
        throw new Error("boom");
      });
    const failed = runWorkflow(enabled, "readiness");
    expect(failed.runs).toHaveLength(1);
    expect(failed.runs[0].status).toBe("failed");
    expect(failed.runs[0].createdTasks).toBe(0);
    expect(failed.runs[0].failedReason).not.toContain("boom");
    expect(failed.tasks).toHaveLength(enabled.tasks.length);
    spy.mockRestore();
    const retried = runWorkflow(failed, "readiness");
    expect(retried.runs[0].status).toBe("success");
    expect(retried.runs[0].createdTasks).toBe(1);
    expect(retried.runs).toHaveLength(2);
    expect(retried.runs[0].id).not.toBe(failed.runs[0].id);
    expect(retried.runs[1].status).toBe("failed");
    expect(retried.tasks).toHaveLength(enabled.tasks.length + 1);
  });

  it("失败后重试不重复建任务：dedupeKey 拦截活跃同键任务", () => {
    const first = runWorkflow(seed(), "stock");
    const failed = recordFailedRun(first, "stock", "存储失败");
    const retried = runWorkflow(failed, "stock");
    expect(retried.runs[0].createdTasks).toBe(0);
    expect(retried.runs[0].dedupedCount).toBe(2);
    expect(retried.tasks).toHaveLength(first.tasks.length);
  });
});

describe("O6 不可变性", () => {
  it("runWorkflow 与 recordFailedRun 不修改源状态", () => {
    const before = seed();
    const snapshot = JSON.stringify(before);
    runWorkflow(before, "stock");
    recordFailedRun(before, "stock", "存储失败");
    expect(JSON.stringify(before)).toBe(snapshot);
  });
});