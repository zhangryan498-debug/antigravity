import { describe, expect, it } from "vitest";
import { createSeed } from "./seed";
import { exportShopifyCsv, parseShopifyCsv } from "./shopifyCsv";

describe("P1-A Shopify 标准 CSV 导入导出闭环", () => {
  it("导出包含官方标准列头，且能无损往返导入新商品并自动去重已有 SKU", () => {
    const seed = createSeed();
    const { csv, exportedCount } = exportShopifyCsv(seed);
    expect(exportedCount).toBe(5);
    expect(csv).toContain("Handle,Title,Body (HTML),Vendor,Type,Tags,Published,Variant SKU");
    expect(csv).toContain("AST-TOTE-001");

    // 针对空目录导入应完整还原 5 件商品
    const parsedFresh = parseShopifyCsv(csv, []);
    expect(parsedFresh.errors).toEqual([]);
    expect(parsedFresh.inputs).toHaveLength(5);
    expect(parsedFresh.inputs[0].sku).toBe("AST-TOTE-001");
    expect(parsedFresh.inputs[0].priceCents).toBe(12800);

    // 针对已有相同目录再次导入应全部被幂等跳过
    const parsedDup = parseShopifyCsv(csv, seed.products);
    expect(parsedDup.inputs).toHaveLength(0);
    expect(parsedDup.skippedDuplicateCount).toBe(5);
  });
});
