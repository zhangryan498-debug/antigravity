import { parseCsv } from "./csvImport";
import type { Product, ProductInput, StudioState } from "./model";

/**
 * P1-A Shopify 官方标准 CSV 双向兼容转换器（离线兜底轨道）
 * 字段遵循 Shopify Products CSV 官方列名标准：
 * Handle, Title, Body (HTML), Vendor, Type, Tags, Published, Variant SKU,
 * Variant Inventory Qty, Variant Price, Variant Compare At Price, SEO Title, SEO Description, Status
 */

export const SHOPIFY_CSV_HEADERS = [
  "Handle",
  "Title",
  "Body (HTML)",
  "Vendor",
  "Type",
  "Tags",
  "Published",
  "Variant SKU",
  "Variant Inventory Qty",
  "Variant Price",
  "Variant Compare At Price",
  "SEO Title",
  "SEO Description",
  "Status",
] as const;

function csvCell(value: string | number | boolean | undefined): string {
  const raw = value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function toShopifyHandle(sku: string, name: string): string {
  const fromName = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return fromName || sku.toLowerCase();
}

function stripSimpleHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function exportShopifyCsv(state: StudioState): {
  csv: string;
  exportedCount: number;
  skippedArchivedCount: number;
} {
  const active = state.products.filter((p) => p.status !== "archived");
  const skippedArchivedCount = state.products.length - active.length;
  const vendor = state.site.brand || "BusinessHub Studio";

  const lines: string[] = [SHOPIFY_CSV_HEADERS.join(",")];
  for (const p of active) {
    const isReady = p.status === "ready";
    const row = [
      toShopifyHandle(p.sku, p.name),
      p.name,
      p.description,
      vendor,
      p.category,
      isReady ? "approved" : p.status,
      isReady ? "TRUE" : "FALSE",
      p.sku,
      p.stock,
      (p.priceCents / 100).toFixed(2),
      p.compareAtCents ? (p.compareAtCents / 100).toFixed(2) : "",
      p.seoTitle,
      p.description.slice(0, 160),
      isReady ? "active" : "draft",
    ];
    lines.push(row.map(csvCell).join(","));
  }

  return {
    csv: `${lines.join("\n")}\n`,
    exportedCount: active.length,
    skippedArchivedCount,
  };
}

export function parseShopifyCsv(
  csvText: string,
  existingProducts: readonly Product[],
): {
  inputs: ProductInput[];
  skippedDuplicateCount: number;
  errors: string[];
} {
  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    return {
      inputs: [],
      skippedDuplicateCount: 0,
      errors: ["Shopify CSV 至少需要表头与 1 行商品数据"],
    };
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (names: string[]) =>
    headers.findIndex((h) => names.includes(h));

  const titleCol = idx(["title", "name"]);
  const handleCol = idx(["handle"]);
  const bodyCol = idx(["body (html)", "description"]);
  const typeCol = idx(["type", "product category", "category"]);
  const skuCol = idx(["variant sku", "sku"]);
  const qtyCol = idx(["variant inventory qty", "stock", "inventory"]);
  const priceCol = idx(["variant price", "price"]);
  const compareCol = idx(["variant compare at price", "compare at price"]);
  const seoTitleCol = idx(["seo title", "seotitle"]);

  if (titleCol < 0 || priceCol < 0) {
    return {
      inputs: [],
      skippedDuplicateCount: 0,
      errors: ["未识别到标准 Shopify CSV 列头（需包含 Title 与 Variant Price）"],
    };
  }

  const seenSkus = new Set(existingProducts.map((p) => p.sku.toUpperCase()));
  const inputs: ProductInput[] = [];
  const errors: string[] = [];
  let skippedDuplicateCount = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const cells = rows[i];
    const rowNum = i + 1;
    const get = (col: number) =>
      col >= 0 && col < cells.length ? cells[col].trim() : "";

    const title = get(titleCol);
    const rawSku = get(skuCol) || get(handleCol);
    // Shopify 多变体 CSV 次行往往省略 Title，仅首行代表主商品
    if (!title && !rawSku) continue;
    if (!title) continue;

    const cleanSku = rawSku
      .replace(/[^A-Za-z0-9_-]/g, "-")
      .replace(/^-+|-+$/g, "")
      .toUpperCase()
      .slice(0, 64);
    if (cleanSku.length < 2) {
      errors.push(`第 ${rowNum} 行缺少合法 Variant SKU 或 Handle`);
      continue;
    }
    if (seenSkus.has(cleanSku)) {
      skippedDuplicateCount += 1;
      continue;
    }

    const priceNum = Number.parseFloat(get(priceCol));
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      errors.push(`第 ${rowNum} 行 Variant Price 价格无效`);
      continue;
    }
    const priceCents = Math.round(priceNum * 100);

    const compareRaw = get(compareCol);
    const compareNum = compareRaw ? Number.parseFloat(compareRaw) : NaN;
    const compareAtCents =
      Number.isFinite(compareNum) && compareNum > 0
        ? Math.round(compareNum * 100)
        : undefined;

    const qtyRaw = get(qtyCol);
    const stock = qtyRaw ? Math.max(0, Number.parseInt(qtyRaw, 10) || 0) : 0;
    const category = get(typeCol) || "Shopify Imported";
    const description = stripSimpleHtml(get(bodyCol)).slice(0, 3000);
    const seoTitle = (get(seoTitleCol) || title).slice(0, 70);

    seenSkus.add(cleanSku);
    inputs.push({
      name: title.slice(0, 120),
      sku: cleanSku,
      category: category.slice(0, 80),
      priceCents,
      ...(compareAtCents ? { compareAtCents } : {}),
      stock,
      description,
      seoTitle,
    });
  }

  return { inputs, skippedDuplicateCount, errors };
}

export function downloadShopifyCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
