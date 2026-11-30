import type { ProductInput } from "./model";

/**
 * N1 商品 CSV 导入（规格：/Users/mac/works/docs/businesshub-csv-import-spec.md，#15 已验收）。
 * 自写 RFC4180 子集解析器（不引新依赖）；现状 7 字段契约＋USD，不扩字段。
 * 关键不变量：确认前不落库；错误行永不落库；整批原子提交（写入侧在 store.bulkImport＋App）。
 */

export const CSV_TEMPLATE = `name,sku,category,price,stock,description,seoTitle
Studio Tray,TRAY-001,Home,64.00,4,A considered everyday tray.,Studio Tray | Atelier Noma
Linen Shirt,SHIRT-002,Apparel,112.00,32,,
`;

export const CONTRACT_FIELDS = [
  { key: "name", label: "商品名称", required: true },
  { key: "sku", label: "SKU", required: true },
  { key: "category", label: "分类", required: true },
  { key: "price", label: "价格（USD）", required: true },
  { key: "stock", label: "库存", required: true },
  { key: "description", label: "商品描述", required: false },
  { key: "seoTitle", label: "SEO 标题", required: false },
] as const;

export type ContractFieldKey = (typeof CONTRACT_FIELDS)[number]["key"];
/** 契约字段 → 文件列下标；-1 表示未映射。 */
export type FieldMapping = Record<ContractFieldKey, number>;

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_DATA_ROWS = 5000;

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** RFC4180 子集：引号内逗号/换行、转义引号 ""、CRLF/LF/CR、BOM；未闭合引号报错。 */
export function parseCsv(text: string): string[][] {
  const src = stripBom(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let i = 0;
  const pushCell = () => {
    row.push(cell);
    cell = "";
  };
  const pushRow = () => {
    pushCell();
    rows.push(row);
    row = [];
  };
  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && cell === "") {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ",") {
      pushCell();
      i += 1;
      continue;
    }
    if (ch === "\r") {
      if (src[i + 1] === "\n") i += 1;
      pushRow();
      i += 1;
      continue;
    }
    if (ch === "\n") {
      pushRow();
      i += 1;
      continue;
    }
    cell += ch;
    i += 1;
  }
  if (inQuotes) throw new Error("CSV 引号未闭合，无法解析");
  if (cell !== "" || row.length) pushRow();
  while (
    rows.length &&
    rows[rows.length - 1].length === 1 &&
    rows[rows.length - 1][0] === ""
  )
    rows.pop();
  return rows;
}

export type DecodedCsv = { text: string; hasReplacement: boolean };

/** 编码解码：U+FFFD 替换符检出（规格 R10c，未解决前阻断校验）。 */
export function decodeCsv(
  buffer: ArrayBuffer,
  encoding: "utf-8" | "gbk",
): DecodedCsv {
  const text = new TextDecoder(encoding).decode(buffer);
  return { text, hasReplacement: text.includes("\uFFFD") };
}

/** 同名列自动映射（trim＋大小写不敏感）；未命中为 -1。 */
export function autoMap(headers: string[]): FieldMapping {
  const mapping = {} as FieldMapping;
  for (const field of CONTRACT_FIELDS) {
    mapping[field.key] = headers.findIndex(
      (header) => header.trim().toLowerCase() === field.key.toLowerCase(),
    );
  }
  return mapping;
}

/** R10a 文件级上限（5MB/5000 行起步值，规格 §3.2）。 */
export function checkFileLimits(
  byteLength: number,
  dataRowCount: number,
): string | null {
  if (byteLength > MAX_FILE_BYTES)
    return `文件超出上限（5MB），当前 ${(byteLength / 1024 / 1024).toFixed(2)}MB`;
  if (dataRowCount > MAX_DATA_ROWS)
    return `文件超出上限（5000 行），当前 ${dataRowCount} 行`;
  return null;
}

export type RowError = {
  rowNumber: number;
  column: string;
  reason: string;
  rawLine: string;
};
export type ValidatedRow = {
  rowNumber: number;
  input: ProductInput;
  rawLine: string;
  missingContent: boolean;
};
export type ValidationResult = { valid: ValidatedRow[]; errors: RowError[] };

/**
 * 逐行校验 R1-R9（规格 §3.1）：错误行进入报告不阻断成功行；
 * R4 查重对已有商品＋文件内先行有效行（规范化大写后比较，保留首个有效行）。
 * 中文错误文案，禁 Zod 英文原文（BL-05/UX-11）。
 */
export function validateRows(
  dataRows: string[][],
  headerCount: number,
  mapping: FieldMapping,
  existingSkus: Iterable<string>,
): ValidationResult {
  const existing = new Set<string>();
  for (const sku of existingSkus) existing.add(sku.trim().toUpperCase());
  const reserved = new Map<string, number>();
  const valid: ValidatedRow[] = [];
  const errors: RowError[] = [];

  dataRows.forEach((cells, idx) => {
    const rowNumber = idx + 1;
    const rawLine = cells.join(",");
    const rowErrors: RowError[] = [];
    const push = (column: string, reason: string) =>
      rowErrors.push({ rowNumber, column, reason, rawLine });

    if (cells.length !== headerCount) {
      push(
        "行结构",
        `第 ${rowNumber} 行列数与模板不符（期望 ${headerCount} 列，实际 ${cells.length} 列）`,
      );
      errors.push(...rowErrors);
      return;
    }
    const get = (key: ContractFieldKey) => {
      const i = mapping[key];
      return i >= 0 && i < cells.length ? cells[i] : "";
    };
    const name = get("name").trim();
    const skuRaw = get("sku").trim();
    const sku = skuRaw.toUpperCase();
    const category = get("category").trim();
    const priceRaw = get("price").trim();
    const stockRaw = get("stock").trim();
    const description = get("description");
    const seoTitle = get("seoTitle");

    // R1 必填缺失
    if (!name) push("name", `第 ${rowNumber} 行 [name]：必填项缺失`);
    if (!skuRaw) push("sku", `第 ${rowNumber} 行 [sku]：必填项缺失`);
    if (!category)
      push("category", `第 ${rowNumber} 行 [category]：必填项缺失`);
    if (!priceRaw) push("price", `第 ${rowNumber} 行 [price]：必填项缺失`);
    if (!stockRaw) push("stock", `第 ${rowNumber} 行 [stock]：必填项缺失`);
    // R2 名称长度
    if (name && name.length < 2) push("name", "商品名称至少 2 个字符");
    if (name.length > 120) push("name", "商品名称最多 120 个字符");
    // R3 SKU 格式
    if (skuRaw && (sku.length < 2 || sku.length > 64))
      push("sku", "SKU 长度须为 2-64 个字符");
    else if (skuRaw && !/^[A-Z0-9_-]+$/.test(sku))
      push("sku", "SKU 仅支持字母、数字、横线和下划线");
    // R7 分类/文本超长
    if (category && category.length > 80) push("category", "分类最多 80 个字符");
    if (description.length > 3000)
      push("description", "商品描述最多 3000 个字符");
    if (seoTitle.length > 70) push("seoTitle", "SEO 标题最多 70 个字符");
    // R5/R8 价格（元转分 Math.round，与现 UI 一致）
    let priceCents = 0;
    if (priceRaw) {
      const n = Number(priceRaw);
      if (Number.isNaN(n)) push("price", "价格必须为数值");
      else {
        const decimals = priceRaw.includes(".")
          ? priceRaw.split(".")[1].length
          : 0;
        if (decimals > 2) push("price", "价格格式非法（最多两位小数）");
        priceCents = Math.round(n * 100);
        if (priceCents <= 0) push("price", "价格必须大于 0");
        else if (priceCents > 100_000_000) push("price", "价格超出上限");
      }
    }
    // R6/R8 库存
    let stock = 0;
    if (stockRaw) {
      const n = Number(stockRaw);
      if (Number.isNaN(n)) push("stock", "库存必须为数值");
      else if (!Number.isInteger(n)) push("stock", "库存必须为整数");
      else if (n < 0) push("stock", "库存不能为负数");
      else if (n > 10_000_000) push("stock", "库存超出上限");
      else stock = n;
    }

    if (rowErrors.length) {
      errors.push(...rowErrors);
      return;
    }
    // R4 重复 SKU（仅对其它规则全过的行查重；文件内保留首个有效行）
    if (existing.has(sku)) {
      errors.push({
        rowNumber,
        column: "sku",
        reason: `SKU 已存在（与现有商品 ${sku} 重复）`,
        rawLine,
      });
      return;
    }
    const firstRow = reserved.get(sku);
    if (firstRow !== undefined) {
      errors.push({
        rowNumber,
        column: "sku",
        reason: `SKU 已存在（与本文件第 ${firstRow} 行重复）`,
        rawLine,
      });
      return;
    }
    reserved.set(sku, rowNumber);
    valid.push({
      rowNumber,
      input: { name, sku, category, priceCents, stock, description, seoTitle },
      rawLine,
      missingContent: !description.trim() || !seoTitle.trim(),
    });
  });

  return { valid, errors };
}

/** R11 公式注入转义：= + - @ 开头的单元格加 ' 前缀（防 Excel 执行公式）。 */
export function escapeFormulaCell(value: string): string {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

function csvCell(value: string): string {
  const escaped = escapeFormulaCell(value);
  return /[",\r\n]/.test(escaped)
    ? `"${escaped.replace(/"/g, '""')}"`
    : escaped;
}

/** 错误报告（规格 §3.3）：仅失败行；列＝数据行号,列名,原因,原始行内容；UTF-8。 */
export function buildErrorReport(errors: RowError[]): string {
  const lines = ["数据行号,列名,原因,原始行内容"];
  for (const error of errors)
    lines.push(
      [String(error.rowNumber), error.column, error.reason, error.rawLine]
        .map(csvCell)
        .join(","),
    );
  return lines.join("\n") + "\n";
}
