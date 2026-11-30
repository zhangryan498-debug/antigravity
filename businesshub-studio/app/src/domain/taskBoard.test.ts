import { describe, expect, it } from "vitest";
import { createSeed } from "./seed";
import {
  addTask,
  normalizeDueAt,
  runWorkflow,
  transitionTask,
  updateTaskMeta,
} from "./store";
import { taskInputSchema } from "./model";

const baseInput = { title: "联系供应商补货" };

describe("O4 addTask 手动建任务", () => {
  it("创建 todo/手动创建/normal/无 dedupeKey 的任务", () => {
    const seed = createSeed();
    const next = addTask(seed, baseInput);
    const task = next.tasks[0];
    expect(task.title).toBe("联系供应商补货");
    expect(task.state).toBe("todo");
    expect(task.source).toBe("手动创建");
    expect(task.priority).toBe("normal");
    expect(task.dedupeKey).toBeUndefined();
    expect(next.tasks).toHaveLength(seed.tasks.length + 1);
  });

  it("标题 trim 后必填，空/纯空白被拦截（中文）", () => {
    const seed = createSeed();
    expect(() => addTask(seed, { title: "   " })).toThrow(/请填写任务标题/);
    expect(() => addTask(seed, { title: "" })).toThrow(/请填写任务标题/);
    expect(addTask(seed, { title: "  带空格  " }).tasks[0].title).toBe("带空格");
  });

  it("标题 >150 被拦截（中文，禁 Zod 英文）", () => {
    const seed = createSeed();
    expect(() => addTask(seed, { title: "a".repeat(151) })).toThrow(
      /标题最多 150 个字符/,
    );
    expect(() => addTask(seed, { title: "a".repeat(151) })).not.toThrow(
      /String must contain/,
    );
  });

  it("可选 assignee/dueAt/description 正确写入，空值省略", () => {
    const seed = createSeed();
    const next = addTask(seed, {
      title: "T",
      assignee: "Miko",
      dueAt: "2026-12-01T18:00:00+08:00",
      description: "备注",
    });
    const task = next.tasks[0];
    expect(task.assignee).toBe("Miko");
    expect(task.dueAt).toBe(new Date("2026-12-01T18:00:00+08:00").toISOString());
    expect(task.description).toBe("备注");
    const empty = addTask(seed, { title: "T", assignee: "", dueAt: "", description: "" });
    expect(empty.tasks[0].assignee).toBeUndefined();
    expect(empty.tasks[0].dueAt).toBeUndefined();
    expect(empty.tasks[0].description).toBeUndefined();
  });

  it("assignee >40 / description >1000 / dueAt 非法 被拦截（中文）", () => {
    const seed = createSeed();
    expect(() => addTask(seed, { title: "T", assignee: "x".repeat(41) })).toThrow(
      /负责人最多 40 个字符/,
    );
    expect(() =>
      addTask(seed, { title: "T", description: "x".repeat(1001) }),
    ).toThrow(/描述最多 1000 个字符/);
    expect(() => addTask(seed, { title: "T", dueAt: "not-a-date" })).toThrow(
      /截止时间格式非法/,
    );
  });

  it("不修改源状态（不可变）", () => {
    const seed = createSeed();
    const before = JSON.stringify(seed);
    addTask(seed, baseInput);
    expect(JSON.stringify(seed)).toBe(before);
  });
});

describe("O4 normalizeDueAt", () => {
  it("空→undefined；日期/日期时间→ISO；非法抛错", () => {
    expect(normalizeDueAt(undefined)).toBeUndefined();
    expect(normalizeDueAt("  ")).toBeUndefined();
    expect(normalizeDueAt("2026-12-01T18:00:00+08:00")).toBe(
      new Date("2026-12-01T18:00:00+08:00").toISOString(),
    );
    expect(normalizeDueAt("2026-12-01")).toBe(new Date("2026-12-01").toISOString());
    expect(() => normalizeDueAt("not-a-date")).toThrow(/截止时间格式非法/);
  });
});

describe("O4 transitionTask 显式状态机", () => {
  it("advance: todo→doing→done，done 终态不再循环", () => {
    const seed = createSeed();
    const added = addTask(seed, baseInput);
    const id = added.tasks[0].id;
    const doing = transitionTask(added, id, "advance");
    expect(doing.tasks[0].state).toBe("doing");
    const done = transitionTask(doing, id, "advance");
    expect(done.tasks[0].state).toBe("done");
    const still = transitionTask(done, id, "advance");
    expect(still).toBe(done); // done 终态：advance 无变化，返回原引用
    expect(still.tasks[0].state).toBe("done");
  });

  it("back: doing→todo；todo back 无变化", () => {
    const seed = createSeed();
    const added = addTask(seed, baseInput);
    const id = added.tasks[0].id;
    const doing = transitionTask(added, id, "advance");
    const back = transitionTask(doing, id, "back");
    expect(back.tasks[0].state).toBe("todo");
    expect(transitionTask(back, id, "back")).toBe(back);
  });

  it("reopen: done→todo 显式；非 done reopen 无变化", () => {
    const seed = createSeed();
    const added = addTask(seed, baseInput);
    const id = added.tasks[0].id;
    const done = transitionTask(transitionTask(added, id, "advance"), id, "advance");
    const reopened = transitionTask(done, id, "reopen");
    expect(reopened.tasks[0].state).toBe("todo");
    expect(transitionTask(added, id, "reopen")).toBe(added); // todo 非 done
  });

  it("未知 id 返回原状态；不修改源状态", () => {
    const seed = createSeed();
    expect(transitionTask(seed, "nope", "advance")).toBe(seed);
    const added = addTask(seed, baseInput);
    const before = JSON.stringify(added);
    transitionTask(added, added.tasks[0].id, "advance");
    expect(JSON.stringify(added)).toBe(before);
  });
});

describe("O4 updateTaskMeta 元数据更新", () => {
  it("改 assignee/dueAt/description，保留 source/dedupeKey/state/title", () => {
    const seed = createSeed();
    const auto = runWorkflow(seed, "stock"); // 产生带 dedupeKey 的自动任务
    const task = auto.tasks.find((t) => t.dedupeKey?.startsWith("stock-"))!;
    const next = updateTaskMeta(auto, task.id, {
      assignee: "Miko",
      dueAt: "2026-12-01T18:00:00+08:00",
      description: "备注",
    });
    const updated = next.tasks.find((t) => t.id === task.id)!;
    expect(updated.assignee).toBe("Miko");
    expect(updated.dueAt).toBeDefined();
    expect(updated.description).toBe("备注");
    expect(updated.source).toBe(task.source);
    expect(updated.dedupeKey).toBe(task.dedupeKey);
    expect(updated.state).toBe(task.state);
    expect(updated.title).toBe(task.title);
  });

  it("空值清除字段；非法值抛错；不改源状态", () => {
    const seed = createSeed();
    const added = addTask(seed, { title: "T", assignee: "A", description: "D" });
    const id = added.tasks[0].id;
    const cleared = updateTaskMeta(added, id, { assignee: "", description: "" });
    expect(cleared.tasks[0].assignee).toBeUndefined();
    expect(cleared.tasks[0].description).toBeUndefined();
    expect(() => updateTaskMeta(added, id, { dueAt: "bad" })).toThrow(
      /截止时间格式非法/,
    );
    const before = JSON.stringify(added);
    updateTaskMeta(added, id, { assignee: "B" });
    expect(JSON.stringify(added)).toBe(before);
  });
});

describe("O4 dedupe 兼容回归（#17 §6 / AC-O4-11/12）", () => {
  it("F5 重开去重：自动任务 done→显式重开→再跑自动化，同键任务数仍为 1", () => {
    const seed = createSeed();
    const first = runWorkflow(seed, "stock");
    const task = first.tasks.find((t) => t.dedupeKey?.startsWith("stock-"))!;
    const key = task.dedupeKey!;
    // 推进至 done
    const doing = transitionTask(first, task.id, "advance");
    const done = transitionTask(doing, task.id, "advance");
    expect(done.tasks.find((t) => t.id === task.id)!.state).toBe("done");
    // 显式重开回 todo
    const reopened = transitionTask(done, task.id, "reopen");
    expect(reopened.tasks.find((t) => t.id === task.id)!.state).toBe("todo");
    // 再跑低库存：同键活跃任务已存在，不重复建
    const again = runWorkflow(reopened, "stock");
    expect(again.tasks.filter((t) => t.dedupeKey === key)).toHaveLength(1);
  });

  it("手动任务无 dedupeKey，不与自动化键碰撞、不影响去重", () => {
    const seed = createSeed();
    const manual = addTask(seed, { title: "补货：手动同名" });
    expect(manual.tasks[0].dedupeKey).toBeUndefined();
    const run = runWorkflow(manual, "stock");
    // 自动化仍按自己的键正常建任务，手动任务不占用键
    const autoKeys = run.tasks.filter((t) => t.dedupeKey?.startsWith("stock-"));
    expect(autoKeys.length).toBeGreaterThan(0);
    expect(run.tasks.filter((t) => t.source === "手动创建")).toHaveLength(1);
  });

  it("done 自动任务不阻塞新一轮自动化（现有行为保留）", () => {
    const seed = createSeed();
    const first = runWorkflow(seed, "stock");
    const task = first.tasks.find((t) => t.dedupeKey?.startsWith("stock-"))!;
    const done = transitionTask(transitionTask(first, task.id, "advance"), task.id, "advance");
    const again = runWorkflow(done, "stock");
    // done 后自动化可再建新一轮（同键 done 不阻塞）
    expect(again.tasks.filter((t) => t.dedupeKey === task.dedupeKey)).toHaveLength(2);
  });
});

describe("O4 taskInputSchema 契约", () => {
  it("可选字段向后兼容：旧任务无新字段仍可解析", () => {
    const seed = createSeed();
    for (const task of seed.tasks) {
      expect(task.assignee).toBeUndefined();
      expect(task.dueAt).toBeUndefined();
    }
    expect(taskInputSchema.parse({ title: "T" })).toEqual({ title: "T" });
  });
});