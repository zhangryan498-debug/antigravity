import { describe, expect, it } from "vitest";
import { createSeed } from "./seed";
import { bulkImport } from "./store";
import {
  CONTRACT_FIELDS,
  CSV_TEMPLATE,
  MAX_DATA_ROWS,
  MAX_FILE_BYTES,
  autoMap,
  buildErrorReport,
  checkFileLimits,
  decodeCsv,
  escapeFormulaCell,
  parseCsv,
  validateRows,
} from "./csvImport";

/**
 * N1 单测（规格 businesshub-csv-import-spec.md §3/§5）：
 * 解析边界、编码、映射、R1-R9 行级规则、R10 上限、R11 转义、R12 原子/幂等。
 */

const HEADERS = [
  "name",
  "sku",
  "category",
  "price",
  "stock",
  "description",
  "seoTitle",
];
const FIXTURE = `name,sku,category,price,stock,description,seoTitle
Import A,IMP-A-001,Home,10.00,5,Desc A,SEO A
Import B,IMP-B-002,Home,20.00,6,Desc B,SEO B
Import C,IMP-C-003,Home,30.00,7,Desc C,SEO C
Import D,IMP-D-004,Home,40.00,8,Desc D,SEO D
Bad Row,IMP-BAD-005,Home,-5,9,Desc Bad,SEO Bad
`;

function validateText(text: string, existingSkus: string[] = []) {
  const rows = parseCsv(text);
  return validateRows(rows.slice(1), rows[0].length, autoMap(rows[0]), existingSkus);
}

describe("N1 parseCsv (RFC4180 subset)", () => {
  it("parses the spec fixture into 6 rows of 7 cells", () => {
    const rows = parseCsv(FIXTURE);
    expect(rows).toHaveLength(6);
    expect(rows.every((row) => row.length === 7)).toBe(true);
  });

  it("handles quoted commas, escaped quotes, CRLF and BOM", () => {
    const text = '\uFEFFname,sku\r\n"Tray, Large","A""B"\r\n';
    const rows = parseCsv(text);
    expect(rows).toEqual([
      ["name", "sku"],
      ["Tray, Large", 'A"B'],
    ]);
  });

  it("handles CR-only line endings and multiline quoted cells", () => {
    const rows = parseCsv('a,b\r"c\nd",e\r');
    expect(rows).toEqual([
      ["a", "b"],
      ["c\nd", "e"],
    ]);
  });

  it("throws on unclosed quotes", () => {
    expect(() => parseCsv('a,"b')).toThrow("引号未闭合");
  });

  it("template matches the spec header and two example rows", () => {
    const rows = parseCsv(CSV_TEMPLATE);
    expect(rows[0]).toEqual(HEADERS);
    expect(rows).toHaveLength(3);
    expect(rows[2][5]).toBe("");
  });
});

describe("N1 decodeCsv", () => {
  it("decodes GBK bytes correctly", () => {
    const buffer = Uint8Array.from([0xc4, 0xe3, 0xba, 0xc3]).buffer;
    const decoded = decodeCsv(buffer, "gbk");
    expect(decoded.text).toBe("你好");
    expect(decoded.hasReplacement).toBe(false);
  });

  it("flags undecodable bytes with U+FFFD", () => {
    const buffer = Uint8Array.from([0xff, 0xfe, 0x41]).buffer;
    const decoded = decodeCsv(buffer, "utf-8");
    expect(decoded.hasReplacement).toBe(true);
  });
});

describe("N1 mapping and file limits", () => {
  it("auto-maps same-name columns case-insensitively", () => {
    const mapping = autoMap(["Name", "SKU", "category", "price", "stock", "x", "y"]);
    expect(mapping.name).toBe(0);
    expect(mapping.sku).toBe(1);
    expect(mapping.description).toBe(-1);
  });

  it("rejects files over 5MB or 5000 rows", () => {
    expect(checkFileLimits(MAX_FILE_BYTES + 1, 10)).toContain("5MB");
    expect(checkFileLimits(100, MAX_DATA_ROWS + 1)).toContain("5000");
    expect(checkFileLimits(100, 10)).toBeNull();
  });

  it("contract fields stay at 7 with 5 required", () => {
    expect(CONTRACT_FIELDS).toHaveLength(7);
    expect(CONTRACT_FIELDS.filter((field) => field.required)).toHaveLength(5);
  });
});

describe("N1 validateRows (R1-R9)", () => {
  it("AC-N1-1: fixture 5 rows with 1 bad row yields 4 valid + 1 error", () => {
    const result = validateText(FIXTURE);
    expect(result.valid).toHaveLength(4);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].rowNumber).toBe(5);
    expect(result.errors[0].column).toBe("price");
    expect(result.errors[0].reason).toBe("价格必须大于 0");
    expect(result.errors[0].rawLine).toContain("IMP-BAD-005");
  });

  it("R1: missing required fields are reported per column in Chinese", () => {
    const result = validateText(
      "name,sku,category,price,stock,description,seoTitle\n,SKU-1,,10,5,,\n",
    );
    expect(result.valid).toHaveLength(0);
    expect(result.errors.map((error) => error.column)).toEqual(
      expect.arrayContaining(["name", "category"]),
    );
    expect(result.errors[0].reason).toContain("必填项缺失");
  });

  it("R2/R3: name length and SKU format use Chinese messages", () => {
    const result = validateText(
      "name,sku,category,price,stock,description,seoTitle\nA,bad sku,Home,10,5,,\n",
    );
    expect(result.errors.map((error) => error.reason)).toEqual(
      expect.arrayContaining([
        "商品名称至少 2 个字符",
        "SKU 仅支持字母、数字、横线和下划线",
      ]),
    );
  });

  it("R4: duplicate SKU against existing products and within file", () => {
    const seed = createSeed();
    const result = validateText(
      "name,sku,category,price,stock,description,seoTitle\nDup,ast-tote-001,Home,10,5,,\nFirst,IMP-X-001,Home,10,5,,\nSecond,imp-x-001,Home,20,6,,\n",
      seed.products.map((product) => product.sku),
    );
    expect(result.valid).toHaveLength(1);
    expect(result.valid[0].input.sku).toBe("IMP-X-001");
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0].reason).toContain("与现有商品 AST-TOTE-001 重复");
    expect(result.errors[1].reason).toContain("与本文件第 2 行重复");
  });

  it("AC-N1-7: illegal prices 0/-5/abc/1000001 all fail with Chinese reasons", () => {
    const result = validateText(
      "name,sku,category,price,stock,description,seoTitle\nP1,P-1,Home,0,5,,\nP2,P-2,Home,-5,5,,\nP3,P-3,Home,abc,5,,\nP4,P-4,Home,1000001,5,,\nP5,P-5,Home,10.999,5,,\n",
    );
    expect(result.valid).toHaveLength(0);
    expect(result.errors).toHaveLength(5);
    expect(result.errors.map((error) => error.reason)).toEqual([
      "价格必须大于 0",
      "价格必须大于 0",
      "价格必须为数值",
      "价格超出上限",
      "价格格式非法（最多两位小数）",
    ]);
  });

  it("R6: illegal stock values fail with Chinese reasons", () => {
    const result = validateText(
      "name,sku,category,price,stock,description,seoTitle\nS1,S-1,Home,10,-1,,\nS2,S-2,Home,10,1.5,,\nS3,S-3,Home,10,abc,,\nS4,S-4,Home,10,10000001,,\n",
    );
    expect(result.errors.map((error) => error.reason)).toEqual([
      "库存不能为负数",
      "库存必须为整数",
      "库存必须为数值",
      "库存超出上限",
    ]);
  });

  it("R7: overlong seoTitle gives Chinese message, never Zod English", () => {
    const result = validateText(
      `name,sku,category,price,stock,description,seoTitle\nLong,SEO-1,Home,10,5,,${"x".repeat(71)}\n`,
    );
    expect(result.errors[0].reason).toBe("SEO 标题最多 70 个字符");
    expect(JSON.stringify(result.errors)).not.toContain("String must contain");
  });

  it("R9: column count mismatch is a row error; optional empties are valid", () => {
    const result = validateText(
      "name,sku,category,price,stock,description,seoTitle\nShort,SHORT-1,Home,10\nOk,OK-1,Home,10,5,,\n",
    );
    expect(result.errors[0].reason).toContain("列数与模板不符");
    expect(result.valid).toHaveLength(1);
    expect(result.valid[0].missingContent).toBe(true);
    expect(result.valid[0].input.description).toBe("");
  });
});

describe("N1 error report (R11)", () => {
  it("contains only failed rows with row number, column, reason, raw line", () => {
    const result = validateText(FIXTURE);
    const report = buildErrorReport(result.errors);
    const lines = report.trim().split("\n");
    expect(lines[0]).toBe("数据行号,列名,原因,原始行内容");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("5,price,价格必须大于 0");
    expect(lines[1]).toContain("IMP-BAD-005");
  });

  it("escapes formula-leading cells and quotes embedded commas", () => {
    expect(escapeFormulaCell("=cmd()")).toBe("'=cmd()");
    expect(escapeFormulaCell("+1")).toBe("'+1");
    expect(escapeFormulaCell("-1")).toBe("'-1");
    expect(escapeFormulaCell("@x")).toBe("'@x");
    expect(escapeFormulaCell("safe")).toBe("safe");
    const report = buildErrorReport([
      { rowNumber: 1, column: "name", reason: "原因,含逗号", rawLine: "=cmd,SKU-1" },
    ]);
    expect(report).toContain('"原因,含逗号"');
    expect(report).toContain("'=cmd,SKU-1");
  });
});

describe("N1 bulkImport (R12)", () => {
  const inputs = [
    { name: "Import A", sku: "IMP-A-001", category: "Home", priceCents: 1000, stock: 5, description: "Desc A", seoTitle: "SEO A" },
    { name: "Import B", sku: "IMP-B-002", category: "Home", priceCents: 2000, stock: 6, description: "", seoTitle: "" },
  ];

  it("imports rows as draft with the existing 7-field contract", () => {
    const seed = createSeed();
    const next = bulkImport(seed, inputs);
    expect(next.products).toHaveLength(seed.products.length + 2);
    expect(next.products[0].sku).toBe("IMP-A-001");
    expect(next.products[0].status).toBe("draft");
    expect(next.products[0].palette).toBe("sand");
    expect(next.products[0].id).toMatch(/^p-/);
    expect(seed.products).toHaveLength(5);
  });

  it("AC-N1-8: same batch resubmission is idempotent", () => {
    const seed = createSeed();
    const first = bulkImport(seed, inputs);
    const second = bulkImport(first, inputs);
    expect(second.products).toHaveLength(first.products.length);
    expect(second).toEqual(first);
  });

  it("is atomic: an invalid row throws and leaves the source state untouched", () => {
    const seed = createSeed();
    const bad = [...inputs, { ...inputs[0], sku: "BAD-3", priceCents: -1 }];
    expect(() => bulkImport(seed, bad)).toThrow();
    expect(seed.products).toHaveLength(5);
    expect(seed.products.some((product) => product.sku === "IMP-A-001")).toBe(false);
  });

  it("skips SKUs that already exist without overwriting them", () => {
    const seed = createSeed();
    const next = bulkImport(seed, [
      { name: "Dup", sku: "AST-TOTE-001", category: "Home", priceCents: 100, stock: 1, description: "", seoTitle: "" },
    ]);
    expect(next.products).toHaveLength(5);
    expect(next.products.find((product) => product.sku === "AST-TOTE-001")?.name).toBe("Aster Daily Tote");
  });
});
