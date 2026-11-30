import { describe, expect, it } from "vitest";
import { createSeed } from "./seed";
import {
  approveProduct,
  createRelease,
  generateSite,
  updateProduct,
} from "./store";
import {
  checkRestorePreconditions,
  diffReleases,
  enforceReleaseStorageLimits,
  findStaleDraftProducts,
  RELEASES_STORAGE_LIMIT,
  restoreRelease,
  revertRestoreBackup,
} from "./releaseHistory";
import type { StudioState } from "./model";

function buildFiveReadyFixture(): StudioState {
  let state = createSeed();
  // p-shirt 补齐描述与 SEO，p-ceramic 直接审核，使全部 5 件商品均 ready（F1）
  const shirt = state.products.find((p) => p.id === "p-shirt")!;
  state = updateProduct(state, "p-shirt", {
    name: shirt.name,
    sku: shirt.sku,
    category: shirt.category,
    priceCents: shirt.priceCents,
    stock: shirt.stock,
    description: "亚麻透气衬衫，适合日常穿搭。",
    seoTitle: "Noma Linen Shirt | 日常亚麻衬衫",
  });
  state = approveProduct(state, "p-shirt");
  state = approveProduct(state, "p-ceramic");
  state = generateSite(state, {
    ...state.site,
    brand: "NOMA",
    productIds: state.products.map((p) => p.id),
  });
  state = createRelease(state); // V1
  return state;
}

describe("O8 发布历史差异对比与安全恢复（F1–F6 / AC-O8-2..9 / U1–U5）", () => {
  it("F1 + F2：对比 V1 与 V2 的站点字段、选择集增删和商品价格变更，输出四态与旧→新值（AC-O8-2 / AC-O8-5）", () => {
    let state = buildFiveReadyFixture();
    // 修改 candle 价格 4200 -> 4500 并重新审核，调整品牌名/主标题且移除 p-lamp 选择集，生成 V2
    const candle = state.products.find((p) => p.id === "p-candle")!;
    state = updateProduct(state, "p-candle", {
      name: candle.name,
      sku: candle.sku,
      category: candle.category,
      priceCents: 4500,
      stock: candle.stock,
      description: candle.description,
      seoTitle: candle.seoTitle,
    });
    state = approveProduct(state, "p-candle");
    state = generateSite(state, {
      ...state.site,
      brand: "CHANGED",
      headline: "全新秋季陈列上线",
      productIds: state.products
        .filter((p) => p.id !== "p-lamp")
        .map((p) => p.id),
    });
    state = createRelease(state); // V2

    const v2 = state.releases[0];
    const v1 = state.releases[1];
    expect(v2.version).toBe(2);
    expect(v1.version).toBe(1);

    const diff = diffReleases(v1, v2);
    expect(diff.counts.modified).toBeGreaterThanOrEqual(3);
    expect(diff.counts.removed).toBeGreaterThanOrEqual(1);
    expect(diff.counts.same).toBeGreaterThan(0);

    const brandDiff = diff.siteDiffs.find((d) => d.key === "site.brand");
    expect(brandDiff?.state).toBe("modified");
    expect(brandDiff?.oldValue).toBe("NOMA");
    expect(brandDiff?.newValue).toBe("CHANGED");

    const priceDiff = diff.productDiffs.find(
      (d) => d.key === "product.p-candle.priceCents",
    );
    expect(priceDiff?.state).toBe("modified");
    expect(priceDiff?.oldValue).toBe("$42.00");
    expect(priceDiff?.newValue).toBe("$45.00");

    const removedSelection = diff.selectionDiffs.find(
      (d) => d.productId === "p-lamp",
    );
    expect(removedSelection?.state).toBe("removed");

    // 反向对比 V2 -> V1 验证 added 态同样齐全
    const reverseDiff = diffReleases(v2, v1);
    expect(reverseDiff.counts.added).toBeGreaterThanOrEqual(1);
  });

  it("F3：恢复 V1 生成 V3，历史快照逐字不可变，商品目录主数据不回退，保护副本独立存在且不占 releases（AC-O8-3/7/8）", () => {
    let state = buildFiveReadyFixture();
    const candle = state.products.find((p) => p.id === "p-candle")!;
    state = updateProduct(state, "p-candle", {
      name: candle.name,
      sku: candle.sku,
      category: candle.category,
      priceCents: 4500,
      stock: candle.stock,
      description: candle.description,
      seoTitle: candle.seoTitle,
    });
    state = approveProduct(state, "p-candle");
    state = generateSite(state, {
      ...state.site,
      brand: "CHANGED",
      headline: "第二版标题",
    });
    state = createRelease(state); // V2

    const beforeSnapshotJson = JSON.stringify(state.releases);
    const v1Id = state.releases[1].id;
    const v1Site = JSON.stringify(state.releases[1].site);

    const restored = restoreRelease(state, v1Id);
    expect(restored.newVersion).toBe(3);
    expect(restored.state.releases).toHaveLength(3);
    expect(JSON.stringify(restored.state.releases[0].site)).toBe(v1Site);
    expect(JSON.stringify(restored.state.site)).toBe(v1Site);
    // 既有 V2/V1 逐字段完全不变
    expect(JSON.stringify(restored.state.releases.slice(1))).toBe(
      beforeSnapshotJson,
    );
    // U1-A：商品主数据不覆盖（candle 仍为 4500，新快照反映当前 ready 目录）
    expect(
      restored.state.products.find((p) => p.id === "p-candle")?.priceCents,
    ).toBe(4500);
    expect(
      restored.state.releases[0].products.find((p) => p.id === "p-candle")
        ?.priceCents,
    ).toBe(4500);
    // U3-A：保护副本保存了恢复前的 CHANGED 草稿，且不计入 releases
    expect(restored.state.restoreBackup?.site.brand).toBe("CHANGED");
    expect(restored.state.restoreBackup?.targetVersion).toBe(1);

    const reverted = revertRestoreBackup(restored.state);
    expect(reverted.site.brand).toBe("CHANGED");
    expect(reverted.restoreBackup).toBeUndefined();
  });

  it("F4：关联商品退回待审核时站点草稿打标且阻断恢复，重新审核后可继续恢复（AC-O8-4 / AC-O8-9）", () => {
    let state = buildFiveReadyFixture();
    const v1Id = state.releases[0].id;
    const candle = state.products.find((p) => p.id === "p-candle")!;
    state = updateProduct(state, "p-candle", {
      name: candle.name,
      sku: candle.sku,
      category: candle.category,
      priceCents: 4800,
      stock: candle.stock,
      description: candle.description,
      seoTitle: candle.seoTitle,
    });

    const stale = findStaleDraftProducts(state);
    expect(stale).toHaveLength(1);
    expect(stale[0].name).toBe("Moss Candle No. 3");

    const precheck = checkRestorePreconditions(state, v1Id);
    expect(precheck.ok).toBe(false);
    if (!precheck.ok) {
      expect(precheck.reason).toContain("Moss Candle No. 3");
      expect(precheck.blockingProducts[0].id).toBe("p-candle");
    }

    const beforeJson = JSON.stringify(state);
    expect(() => restoreRelease(state, v1Id)).toThrow(/Moss Candle No\. 3/);
    expect(JSON.stringify(state)).toBe(beforeJson);

    const fixed = approveProduct(state, "p-candle");
    const okRes = restoreRelease(fixed, v1Id);
    expect(okRes.newVersion).toBe(2);
    expect(okRes.state.releases).toHaveLength(2);
  });

  it("U5 数量与字节双维度守卫：55 份快照裁剪到 50 份，超出字节预算时自动继续裁剪最旧快照", () => {
    let state = buildFiveReadyFixture();
    for (let i = 0; i < 54; i += 1) {
      state = createRelease(state);
    }
    // 1 + 54 = 55 次创建，自动保留最新 50 份（版本号 55..6）
    expect(state.releases).toHaveLength(RELEASES_STORAGE_LIMIT);
    expect(state.releases[0].version).toBe(55);
    expect(state.releases[49].version).toBe(6);

    // 字节预算裁剪：传入较小的 maxUtf16Units 模拟大商品目录逼近配额
    const tightBudget = enforceReleaseStorageLimits(state, 50, 25_000);
    expect(tightBudget.trimmedByBytes).toBeGreaterThan(0);
    expect(tightBudget.state.releases.length).toBeLessThan(50);
    expect(tightBudget.state.releases[0].version).toBe(55);
  });
});
