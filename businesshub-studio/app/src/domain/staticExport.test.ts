import { describe, expect, it } from "vitest";
import { createSeed } from "./seed";
import type { Product, Release, StudioState } from "./model";
import {
  ExportBlockError,
  STOREFRONT_THEME_TOKENS,
  buildStaticSite,
  crc32,
  escapeHtml,
  exportFilename,
  findBrokenLinks,
  normalizeSiteUrl,
  packageStaticSite,
  renderIndexHtml,
  renderProductHtml,
  renderRobots,
  renderSiteCss,
  renderSitemap,
  resolveExportProducts,
  resolveVersion,
  slugify,
  zipStore,
} from "./staticExport";

/** 构造一个 5 件全 ready、已生成草稿的纯数据状态（不触碰 localStorage）。 */
function readyState(): StudioState {
  const seed = createSeed();
  const products: Product[] = seed.products.map((p) => ({
    ...p,
    status: "ready",
    description: p.description || `${p.name} 的描述。`,
    seoTitle: p.seoTitle || p.name,
  }));
  return {
    ...seed,
    products,
    site: { ...seed.site, generated: true, productIds: products.map((p) => p.id) },
    releases: [],
  };
}

function withSnapshot(state: StudioState, version = 1): StudioState {
  const release: Release = {
    id: `rel-${version}`,
    version,
    createdAt: "2026-11-23T00:00:00.000Z",
    site: state.site,
    products: state.products,
  };
  return { ...state, releases: [release] };
}

describe("escapeHtml / slugify", () => {
  it("转义全部 HTML 特殊字符，XSS 商品名只作文本", () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe(
      "&lt;script&gt;alert(1)&lt;/script&gt;",
    );
    expect(escapeHtml(`a&b"c'd<e>f`)).toBe("a&amp;b&quot;c&#39;d&lt;e&gt;f");
  });

  it("SKU 小写化为合法 slug", () => {
    expect(slugify("AST-TOTE-001")).toBe("ast-tote-001");
    expect(slugify("NOMA_LIN-020")).toBe("noma_lin-020");
  });

  it("拒绝路径穿越与非法字符", () => {
    expect(() => slugify("../etc")).toThrow(ExportBlockError);
    expect(() => slugify("a/b")).toThrow(ExportBlockError);
    expect(() => slugify("a b")).toThrow(ExportBlockError);
  });
});

describe("normalizeSiteUrl", () => {
  it("空输入→占位分支（url=null，无错误）", () => {
    expect(normalizeSiteUrl("")).toEqual({ url: null, error: null });
    expect(normalizeSiteUrl("   ")).toEqual({ url: null, error: null });
  });

  it("合法地址去尾部斜杠", () => {
    expect(normalizeSiteUrl("https://shop.example.com/")).toEqual({
      url: "https://shop.example.com",
      error: null,
    });
  });

  it("非法地址报错", () => {
    expect(normalizeSiteUrl("shop.example.com").error).toBeTruthy();
    expect(normalizeSiteUrl("ftp://shop.example.com").error).toBeTruthy();
    expect(normalizeSiteUrl("not a url").error).toBeTruthy();
  });
});

describe("resolveExportProducts（§3.1 唯一数据源）", () => {
  it("草稿未生成→阻断", () => {
    const state = readyState();
    state.site.generated = false;
    expect(() => resolveExportProducts(state)).toThrow("请先生成站点草稿");
  });

  it("0 件→阻断", () => {
    const state = readyState();
    state.site.productIds = [];
    expect(() => resolveExportProducts(state)).toThrow("需要至少一件已审核商品");
  });

  it("选中商品改回 review→沿用 createRelease 文案阻断", () => {
    const state = readyState();
    state.products[0].status = "review";
    expect(() => resolveExportProducts(state)).toThrow(
      "关联商品已变更，请重新审核或生成草稿",
    );
  });

  it("全部 ready→返回草稿选品交集，不读 releases", () => {
    const state = readyState();
    const products = resolveExportProducts(state);
    expect(products).toHaveLength(5);
    expect(products.map((p) => p.id)).toEqual(state.site.productIds);
  });
});

describe("resolveVersion（§8.2 版本口径）", () => {
  it("无快照→草稿（未存快照）", () => {
    const state = readyState();
    const r = resolveVersion(state, resolveExportProducts(state));
    expect(r.isDraft).toBe(true);
    expect(r.version).toBeNull();
    expect(r.versionLabel).toBe("草稿（未存快照）");
  });

  it("有快照且草稿一致→v1", () => {
    const state = withSnapshot(readyState(), 1);
    const r = resolveVersion(state, resolveExportProducts(state));
    expect(r.isDraft).toBe(false);
    expect(r.version).toBe(1);
    expect(r.versionLabel).toBe("v1");
  });

  it("草稿 site 新于快照→草稿（未存快照）", () => {
    const base = withSnapshot(readyState(), 1);
    const state = { ...base, site: { ...base.site, headline: "改过的标题" } };
    const r = resolveVersion(state, resolveExportProducts(state));
    expect(r.isDraft).toBe(true);
  });

  it("商品内容新于快照→草稿（未存快照）", () => {
    const base = withSnapshot(readyState(), 1);
    const products = base.products.map((p, i) =>
      i === 0 ? { ...p, priceCents: p.priceCents + 100 } : p,
    );
    const state = { ...base, products };
    const r = resolveVersion(state, resolveExportProducts(state));
    expect(r.isDraft).toBe(true);
  });
});

describe("HTML 渲染", () => {
  it("首页恰一个 h1、内链相对、XSS 转义、含 #collection", () => {
    const state = readyState();
    state.products[0].name = "<script>alert(1)</script>";
    const products = resolveExportProducts(state);
    const html = renderIndexHtml(state.site, products);
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toContain('id="collection"');
    expect(html).toContain('href="products/');
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain('<html lang="en">');
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("商品页 h1=商品名、返回首页相对链接、title=seoTitle、description≤160", () => {
    const state = readyState();
    const product = { ...state.products[0], description: "长描述 ".repeat(60) };
    const html = renderProductHtml(product);
    expect(html).toContain(`<h1>${escapeHtml(product.name)}</h1>`);
    expect(html).toContain('href="../index.html"');
    expect(html).toContain(`<title>${escapeHtml(product.seoTitle)}</title>`);
    const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "";
    expect(desc.length).toBeLessThanOrEqual(160);
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).not.toMatch(/https?:\/\//);
  });
});

describe("sitemap / robots 两分支（§4）", () => {
  const paths = ["index.html", "products/a.html", "products/b.html"];

  it("填站点地址→完整 URL，URL 数=1+商品页", () => {
    const xml = renderSitemap(paths, "https://shop.example.com");
    expect(xml.match(/<url>/g)).toHaveLength(3);
    expect(xml).toContain("<loc>https://shop.example.com/index.html</loc>");
    expect(xml).toContain("<loc>https://shop.example.com/products/a.html</loc>");
    const robots = renderRobots("https://shop.example.com");
    expect(robots).toContain("Sitemap: https://shop.example.com/sitemap.xml");
  });

  it("未填→相对占位＋补全域名提示，不算 SEO 达标", () => {
    const xml = renderSitemap(paths, null);
    expect(xml).toContain("<loc>index.html</loc>");
    expect(xml).not.toMatch(/<loc>https?:\/\//);
    const robots = renderRobots(null);
    expect(robots).toContain("部署前需补全域名，sitemap 才会被搜索引擎识别");
    expect(robots).toContain("Sitemap: sitemap.xml");
  });
});

describe("buildStaticSite / 结构校验", () => {
  it("文件清单＝首页+5商品页+CSS+sitemap+robots，内链 100% 可达", () => {
    const result = buildStaticSite(readyState(), "");
    expect(result.productCount).toBe(5);
    expect(result.files.map((f) => f.path)).toEqual([
      "index.html",
      ...result.files.filter((f) => f.path.startsWith("products/")).map((f) => f.path),
      "assets/site.css",
      "sitemap.xml",
      "robots.txt",
    ]);
    expect(result.files.filter((f) => f.path.startsWith("products/"))).toHaveLength(5);
    expect(findBrokenLinks(result.files)).toEqual([]);
    expect(result.seoReady).toBe(false);
    expect(result.warnings).toContain("部署前需补全域名，sitemap 才会被搜索引擎识别");
  });

  it("填站点地址→seoReady=true，sitemap 完整 URL", () => {
    const result = buildStaticSite(readyState(), "https://shop.example.com");
    expect(result.seoReady).toBe(true);
    const sitemap = result.files.find((f) => f.path === "sitemap.xml")!.content;
    expect(sitemap).toContain("https://shop.example.com/index.html");
    expect(findBrokenLinks(result.files)).toEqual([]);
  });

  it("非 ready 引用→抛 ExportBlockError，不产生文件", () => {
    const state = readyState();
    state.products[1].status = "draft";
    expect(() => buildStaticSite(state, "")).toThrow(ExportBlockError);
  });
});

describe("STORE zip 编码", () => {
  it("crc32 标准校验值", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("zip 含本地头/中央目录/EOCD 签名，条目数正确", () => {
    const bytes = zipStore([
      { path: "a.txt", bytes: new TextEncoder().encode("hello") },
      { path: "b/c.txt", bytes: new TextEncoder().encode("world") },
    ]);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const eocdSig = view.getUint32(bytes.length - 22, true);
    expect(eocdSig).toBe(0x06054b50);
    expect(view.getUint16(bytes.length - 22 + 10, true)).toBe(2);
  });

  it("packageStaticSite 产出非空 zip", () => {
    const result = buildStaticSite(readyState(), "");
    const bytes = packageStaticSite(result);
    expect(bytes.length).toBeGreaterThan(0);
    expect(bytes[0]).toBe(0x50);
  });
});

describe("exportFilename", () => {
  it("草稿用 draft，快照用 v<version>", () => {
    const now = new Date(2026, 10, 23, 7, 8, 9);
    const draft = buildStaticSite(readyState(), "");
    expect(exportFilename(draft, now)).toBe("noma-atelier-draft-20261123-070809.zip");
    const snap = buildStaticSite(withSnapshot(readyState(), 1), "");
    expect(exportFilename(snap, now)).toBe("noma-atelier-v1-20261123-070809.zip");
  });
});

describe("N2 静态导出图片兼容（AC-N2-13, §8.2, D-N2-5）", () => {
  it("有图时 zip 含 images/ 二进制文件、商品页 img 相对路径可达、alt 已 HTML 转义", () => {
    const state = readyState();
    state.products[0].media = [
      {
        id: "img-hero-1",
        alt: '托特包 <script>alert("x")</script>',
        order: 0,
        mime: "image/png",
        bytes: 8,
      },
      {
        id: "img-side-2",
        alt: "侧面视角",
        order: 1,
        mime: "image/webp",
        bytes: 12,
      },
    ];
    const blobs = new Map<string, Uint8Array>([
      ["img-hero-1", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      ["img-side-2", new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])],
    ]);
    const result = buildStaticSite(state, "https://shop.example.com", blobs);
    expect(result.imageCount).toBe(2);
    expect(result.missingImageCount).toBe(0);
    expect(result.binaryFiles.map((f) => f.path)).toEqual([
      "images/img-hero-1.png",
      "images/img-side-2.webp",
    ]);
    expect(findBrokenLinks(result.files, result.binaryFiles)).toEqual([]);

    const indexHtml = result.files.find((f) => f.path === "index.html")!.content;
    expect(indexHtml).toContain('src="images/img-hero-1.png"');
    expect(indexHtml).toContain("&lt;script&gt;");
    expect(indexHtml).not.toContain("<script>");

    const prodSlug = slugify(state.products[0].sku);
    const prodHtml = result.files.find((f) => f.path === `products/${prodSlug}.html`)!.content;
    expect(prodHtml).toContain('src="../images/img-hero-1.png"');
    expect(prodHtml).toContain('src="../images/img-side-2.webp"');
    expect(prodHtml).toContain("&lt;script&gt;");

    // 打包后的 zip 条目总数 = 文本文件数 + 图片数
    const zipBytes = packageStaticSite(result);
    const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
    expect(view.getUint16(zipBytes.length - 22 + 10, true)).toBe(
      result.files.length + result.binaryFiles.length,
    );
  });

  it("缺 blob 时记录 missingImageCount 并回退色块，且消费者页面不暴露「图片待补充」（D-N2-5）", () => {
    const state = readyState();
    state.products[0].media = [
      { id: "missing-blob-id", alt: "缺失图", order: 0, mime: "image/jpeg", bytes: 100 },
    ];
    const result = buildStaticSite(state, "https://shop.example.com", new Map());
    expect(result.missingImageCount).toBe(1);
    expect(result.imageCount).toBe(0);
    expect(result.warnings.some((w) => w.includes("1 张图片文件缺失"))).toBe(true);
    for (const f of result.files) {
      expect(f.content).not.toContain("图片待补充");
    }
  });
});

describe("WS1 slice 17 — exported storefront CSS uses --sf-* tokens only", () => {
  const RAW = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|\b(?:white|black)\b/;
  const themes = ["atelier", "soft", "objects", "monochrome", "botanica"];

  /** Value of one `:root` custom property (text between `name:` and `;`). */
  function tokenValue(rootBody: string, name: string): string {
    const m = rootBody.match(new RegExp(`(?:^|[\\s;{])${name}:\\s*([^;]+);`));
    if (!m) throw new Error(`missing ${name}`);
    return m[1].trim();
  }

  /** Lower-case 6-digit hex → [r, g, b]; asserts the exact hex shape first. */
  function hexChannels(value: string): number[] {
    expect(value).toMatch(/^#[0-9a-f]{6}$/);
    return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
  }

  /** `name(a, b, c, d)` → { fn, channels }; re-formatting must round-trip exactly. */
  function colourFn(value: string): { fn: string; channels: number[] } {
    const m = value.match(/^([a-z]+)\(([^()]*)\)$/);
    if (!m) throw new Error(`not a colour function: ${value}`);
    const parsed = { fn: m[1], channels: m[2].split(",").map((c) => Number(c.trim())) };
    expect(`${parsed.fn}(${parsed.channels.join(", ")})`).toBe(value);
    return parsed;
  }

  type VarRef = { name: string; fallback: string | null; index: number };

  /** Balanced-parenthesis var(...) extractor: every var( — nested ones included. */
  function extractVarRefs(css: string): VarRef[] {
    const refs: VarRef[] = [];
    for (const m of css.matchAll(/\bvar\(/gi)) {
      const open = (m.index ?? 0) + m[0].length;
      let depth = 1;
      let comma = -1;
      let i = open;
      for (; i < css.length && depth > 0; i++) {
        const c = css[i];
        if (c === "(") depth++;
        else if (c === ")") depth--;
        else if (c === "," && depth === 1 && comma < 0) comma = i;
      }
      if (depth !== 0) throw new Error(`unbalanced var( at ${m.index}`);
      const close = i - 1;
      refs.push({
        name: css.slice(open, comma < 0 ? close : comma).trim(),
        fallback: comma < 0 ? null : css.slice(comma + 1, close).trim(),
        index: m.index ?? 0,
      });
    }
    return refs;
  }

  /** Undefined custom properties (fallback or not) and raw colour fallbacks. */
  function varProblems(css: string, defined: Set<string>): string[] {
    const problems: string[] = [];
    for (const r of extractVarRefs(css)) {
      if (!/^--[\w-]+$/.test(r.name)) problems.push(`malformed var(${r.name})`);
      else if (!defined.has(r.name)) problems.push(`undefined ${r.name}`);
      if (r.fallback !== null && RAW.test(r.fallback)) problems.push(`raw fallback in var(${r.name})`);
    }
    return problems;
  }

  it("balanced-paren var() checker rejects undefined refs and nested raw fallbacks", () => {
    const fn = ["rg", "ba"].join("");
    const defined = new Set(["--a", "--b"]);
    expect(varProblems(".ok { color: var(--a, var(--b)); }", defined)).toEqual([]);
    expect(varProblems(".u { color: var(--missing, var(--a)); }", defined)).toEqual(["undefined --missing"]);
    const nested = `.n { color: var(--a, var(--b, ${fn}(0, 0, 0, 0.5))); }`;
    expect(extractVarRefs(nested).map((r) => r.name)).toEqual(["--a", "--b"]);
    expect(varProblems(nested, defined)).toEqual(["raw fallback in var(--a)", "raw fallback in var(--b)"]);
    expect(() => extractVarRefs(".x { color: var(--a, var(--b); }")).toThrow(/unbalanced/);
  });

  function split(css: string) {
    const noComments = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
    const rootMatch = noComments.match(/:root\s*\{([^}]*)\}/);
    if (!rootMatch) throw new Error("no :root");
    const rootBody = rootMatch[1];
    const rules = noComments.replace(rootMatch[0], "");
    const defined = new Set(Array.from(noComments.matchAll(/(--[\w-]+)\s*:/g), (m) => m[1]));
    return { rootBody, rules, defined };
  }

  it("covers exactly the 5 supported themes", () => {
    expect(Object.keys(STOREFRONT_THEME_TOKENS).sort()).toEqual([...themes].sort());
  });

  for (const theme of themes) {
    it(`${theme}: :root defines the slice-17 tokens with the exact prior values`, () => {
      const { rootBody } = split(renderSiteCss(theme));
      const t = STOREFRONT_THEME_TOKENS[theme];
      expect(hexChannels(tokenValue(rootBody, "--sf-on-ink"))).toEqual([255, 255, 255]);
      expect(colourFn(tokenValue(rootBody, "--sf-arch-shadow"))).toEqual({ fn: "rgba", channels: [28, 25, 23, 0.18] });
      expect(colourFn(tokenValue(rootBody, "--sf-arch-glyph"))).toEqual({ fn: "rgba", channels: [255, 255, 255, 0.85] });
      expect(rootBody).toContain(`--sf-hero-art: ${t.heroArtGradient};`);
      expect(rootBody).toContain(`--sf-arch: ${t.archGradient};`);
      expect(rootBody).toContain(`--sf-ink: ${t.ink};`);
      for (const p of ["sand", "sage", "clay", "stone"]) {
        expect(rootBody).toMatch(new RegExp(`--sf-palette-${p}-color: #[0-9a-f]{6};`));
        expect(rootBody).toMatch(new RegExp(`--sf-palette-${p}-gradient: linear-gradient\\(`));
      }
    });

    it(`${theme}: 0 raw colour declarations outside :root custom properties`, () => {
      const { rules } = split(renderSiteCss(theme));
      const offenders = rules
        .split(/[;{}]/)
        .map((d) => d.trim())
        .filter((d) => d.includes(":") && !d.startsWith("--") && RAW.test(d.slice(d.indexOf(":") + 1)));
      expect(offenders).toEqual([]);
    });

    it(`${theme}: every var(--*) is defined and has no raw fallback`, () => {
      const { rules, defined } = split(renderSiteCss(theme));
      expect(extractVarRefs(rules).length).toBeGreaterThan(40);
      expect(varProblems(rules, defined)).toEqual([]);
      expect(rules).toContain("color: var(--sf-on-ink)");
      expect(rules).toContain("box-shadow: 14px 12px 26px var(--sf-arch-shadow)");
      expect(rules).toContain(".hero-arch span { color: var(--sf-arch-glyph)");
      expect(rules).toContain(".palette-sand { color: var(--sf-palette-sand-color); background: var(--sf-palette-sand-gradient); }");
    });
  }
});
