import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSeed } from "./seed";
import {
  addProduct,
  createRelease,
  generateSite,
  loadState,
  runWorkflow,
  saveState,
} from "./store";
import type { StudioState } from "./model";
import {
  approvePrecheck,
  archiveProducts,
  bulkApprove,
  deleteProducts,
  getProductReference,
  isReferenced,
  referenceDescription,
} from "./catalogActions";

// 规格 §7 验收夹具：版本 1 引用 p-tote；版本 2 引用 p-candle；当前草稿引用 p-tote；
// 追加 DEL-001（draft 有内容、未引用）。覆盖被引用禁删/仅历史引用/可审核/缺内容/幂等/删除撤销。
function fixture(): StudioState {
  const seed = createSeed();
  let s = createRelease(
    generateSite(seed, { ...seed.site, productIds: ["p-tote"] }),
  );
  s = createRelease(generateSite(s, { ...s.site, productIds: ["p-candle"] }));
  s = generateSite(s, { ...s.site, productIds: ["p-tote"] });
  s = addProduct(s, {
    name: "Del Target",
    sku: "DEL-001",
    category: "Home",
    priceCents: 1000,
    stock: 3,
    description: "Desc",
    seoTitle: "SEO",
  });
  return s;
}

const idsOf = (s: StudioState) => s.products.map((p) => p.id);
const statusOf = (s: StudioState, id: string) =>
  s.products.find((p) => p.id === id)?.status;

describe("O7 引用守卫（R1…R4）", () => {
  it("区分当前草稿引用与历史版本引用", () => {
    const s = fixture();
    expect(getProductReference(s, "p-tote")).toEqual({
      draft: true,
      releaseVersions: [1],
    });
    expect(getProductReference(s, "p-candle")).toEqual({
      draft: false,
      releaseVersions: [2],
    });
    expect(isReferenced(s, "p-tote")).toBe(true);
    expect(isReferenced(s, "p-candle")).toBe(true);
    expect(isReferenced(s, "p-ceramic")).toBe(false);
    expect(isReferenced(s, "p-shirt")).toBe(false);
    expect(isReferenced(s, "p-lamp")).toBe(false);
  });

  it("引用提示指明商品名与具体引用来源（R4）", () => {
    const s = fixture();
    const tote = referenceDescription(s, "p-tote");
    expect(tote).toContain("当前站点草稿");
    expect(tote).toContain("历史版本 1");
    expect(referenceDescription(s, "p-candle")).toContain("历史版本 2");
    expect(referenceDescription(s, "p-lamp")).toBe("");
  });
});

describe("O7 删除（R1/R2/R4，D1=A/D2）", () => {
  it("未引用可删、被草稿或历史引用拒绝物理删除并给来源", () => {
    const s = fixture();
    const delId = s.products.find((p) => p.sku === "DEL-001")!.id;
    const result = deleteProducts(s, [delId, "p-tote", "p-candle", "p-shirt"]);
    expect(result.deleted.map((d) => d.sku).sort()).toEqual([
      "DEL-001",
      "NOMA-LIN-020",
    ]);
    expect(result.blocked.map((b) => b.id).sort()).toEqual([
      "p-candle",
      "p-tote",
    ]);
    const toteBlock = result.blocked.find((b) => b.id === "p-tote")!;
    expect(toteBlock.name).toBe("Aster Daily Tote");
    expect(toteBlock.reason).toContain("当前站点草稿");
    expect(toteBlock.reason).toContain("历史版本 1");
    // 被引用商品仍在目录，状态逐字不变
    expect(statusOf(result.state, "p-tote")).toBe("ready");
    expect(statusOf(result.state, "p-candle")).toBe("ready");
    expect(idsOf(result.state)).not.toContain(delId);
    expect(idsOf(result.state)).not.toContain("p-shirt");
  });

  it("删除不修改源状态、不级联删除关联任务（R17/D5）、快照不变", () => {
    const s = fixture();
    const delId = s.products.find((p) => p.sku === "DEL-001")!.id;
    const withTask = runWorkflow(s, "stock"); // 生成 stock-p-candle 等关联任务
    const before = JSON.stringify(withTask);
    const releasesBefore = JSON.stringify(withTask.releases);
    const result = deleteProducts(withTask, [delId, "p-ceramic"]);
    expect(JSON.stringify(withTask)).toBe(before); // 源不变
    expect(JSON.stringify(result.state.releases)).toBe(releasesBefore);
    // 关联任务保留（不级联）
    expect(result.state.tasks.length).toBe(withTask.tasks.length);
  });
});

describe("O7 归档（R1/R3，D3）", () => {
  it("被引用商品可归档，历史快照逐字不变，草稿选择集同步移除", () => {
    const s = fixture();
    const releasesBefore = JSON.stringify(s.releases);
    const before = JSON.stringify(s);
    const result = archiveProducts(s, ["p-tote"]);
    expect(statusOf(result.state, "p-tote")).toBe("archived");
    expect(result.archived.map((a) => a.id)).toEqual(["p-tote"]);
    expect(result.removedFromDraft).toEqual(["p-tote"]);
    expect(result.state.site.productIds).not.toContain("p-tote");
    // 快照深拷贝独立、逐字不变（R3）
    expect(JSON.stringify(result.state.releases)).toBe(releasesBefore);
    expect(JSON.stringify(s)).toBe(before); // 源不变
    // 历史版本里的 p-tote 仍是 ready（不受归档影响）
    expect(result.state.releases[1].products[0].status).toBe("ready");
  });

  it("归档未引用商品不移除草稿选择集；已归档幂等", () => {
    const s = fixture();
    const result = archiveProducts(s, ["p-lamp"]);
    expect(statusOf(result.state, "p-lamp")).toBe("archived");
    expect(result.removedFromDraft).toEqual([]);
    expect(result.state.site.productIds).toContain("p-tote");
    const again = archiveProducts(result.state, ["p-lamp"]);
    expect(again.archived).toEqual([]);
    expect(JSON.stringify(again.state)).toBe(JSON.stringify(result.state));
  });
});

describe("O7 批量审核（R5…R8，D6）", () => {
  it("全选 6 件：成功 2/跳过 4/失败 0，缺内容项状态不变", () => {
    const s = fixture();
    const delId = s.products.find((p) => p.sku === "DEL-001")!.id;
    const all = [delId, "p-tote", "p-ceramic", "p-shirt", "p-candle", "p-lamp"];
    const result = bulkApprove(s, all);
    expect(result.report.success.map((x) => x.id).sort()).toEqual(
      [delId, "p-ceramic"].sort(),
    );
    expect(result.report.skipped).toHaveLength(4);
    expect(result.report.failed).toHaveLength(0);
    const shirtSkip = result.report.skipped.find((x) => x.id === "p-shirt")!;
    expect(shirtSkip.reason).toContain("缺少商品描述或 SEO 标题");
    expect(statusOf(result.state, "p-shirt")).toBe("draft"); // 缺内容永不改状态
    expect(statusOf(result.state, "p-ceramic")).toBe("ready");
    expect(statusOf(result.state, delId)).toBe("ready");
  });

  it("同批重复提交幂等：状态与计数不变（R8）", () => {
    const s = fixture();
    const delId = s.products.find((p) => p.sku === "DEL-001")!.id;
    const all = [delId, "p-tote", "p-ceramic", "p-shirt", "p-candle", "p-lamp"];
    const first = bulkApprove(s, all);
    const second = bulkApprove(first.state, all);
    expect(second.report.success).toHaveLength(0);
    expect(second.report.skipped).toHaveLength(6);
    expect(JSON.stringify(second.state)).toBe(JSON.stringify(first.state));
  });

  it("不修改源状态；不存在商品计失败可重试", () => {
    const s = fixture();
    const before = JSON.stringify(s);
    const result = bulkApprove(s, ["p-ceramic", "p-missing"]);
    expect(JSON.stringify(s)).toBe(before);
    expect(result.report.success.map((x) => x.id)).toEqual(["p-ceramic"]);
    expect(result.report.failed.map((x) => x.id)).toEqual(["p-missing"]);
  });

  it("approvePrecheck 沿用单件语义（已 ready/已归档/缺内容跳过）", () => {
    const s = fixture();
    const find = (id: string) => s.products.find((p) => p.id === id)!;
    expect(approvePrecheck(find("p-tote")).ok).toBe(false); // ready
    expect(approvePrecheck(find("p-shirt")).ok).toBe(false); // 缺内容
    expect(approvePrecheck(find("p-ceramic")).ok).toBe(true); // review 有内容
    const archived = archiveProducts(s, ["p-lamp"]).state;
    expect(
      approvePrecheck(archived.products.find((p) => p.id === "p-lamp")!).reason,
    ).toContain("已归档");
  });
});

describe("O7 自动化兼容（R17，AC-O7-15）", () => {
  it("归档/删除商品后 runWorkflow 不为其新建任务，既有关联任务保留且去重", () => {
    const s = fixture();
    // p-ceramic 库存 8 < 10、p-candle 库存 6 < 10：先跑 stock 生成关联任务
    const ran = runWorkflow(s, "stock");
    expect(
      ran.tasks.some((t) => t.dedupeKey === "stock-p-ceramic"),
    ).toBe(true);
    // 归档 p-ceramic 后再跑：不新建（已归档排除），既有任务保留、去重不重复
    const archived = archiveProducts(ran, ["p-ceramic"]).state;
    const rerun = runWorkflow(archived, "stock");
    expect(
      rerun.tasks.filter((t) => t.dedupeKey === "stock-p-ceramic"),
    ).toHaveLength(1);
    // 删除 DEL-001（库存 3）后跑 stock：不为其建任务
    const delId = s.products.find((p) => p.sku === "DEL-001")!.id;
    const deleted = deleteProducts(s, [delId]).state;
    const stockRun = runWorkflow(deleted, "stock");
    expect(stockRun.tasks.some((t) => t.dedupeKey === `stock-${delId}`)).toBe(
      false,
    );
    // 归档缺内容商品后 content 规则不为其建任务
    const archivedShirt = archiveProducts(s, ["p-shirt"]).state;
    const contentRun = runWorkflow(archivedShirt, "content");
    expect(
      contentRun.tasks.some((t) => t.dedupeKey === "content-p-shirt"),
    ).toBe(false);
  });
});

describe("O7 archived 枚举读取兼容（R13/R15，AC-O7-11）", () => {
  const STORAGE_KEY = "businesshub-studio:v1";
  let storage: Map<string, string>;
  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => void storage.set(k, String(v)),
        removeItem: (k: string) => void storage.delete(k),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("旧数据（无 archived）正常解析；归档状态往返保持", () => {
    const legacy = createSeed();
    saveState(legacy);
    const loaded = loadState();
    expect(loaded.products.map((p) => p.id)).toEqual(
      legacy.products.map((p) => p.id),
    );
    const archived = archiveProducts(loaded, ["p-lamp"]).state;
    saveState(archived);
    const reloaded = loadState();
    expect(reloaded.products.find((p) => p.id === "p-lamp")?.status).toBe(
      "archived",
    );
    expect(reloaded.schemaVersion).toBe(1);
  });
});
