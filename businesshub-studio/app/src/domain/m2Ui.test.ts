import { describe, expect, it } from "vitest";
import {
  LISTING_SOURCE_VERSION_CONFLICT_COPY,
  SITE_ERROR_CODES,
  SITE_ERROR_PARTS,
  SITE_FALLBACK_ERROR_COPY,
  SITE_MANAGER_PERMISSION_DENIED_COPY,
  SITE_NETWORK_ERROR_COPY,
  formatSiteError,
  isSiteErrorCode,
  renderSiteErrorCopy,
} from "../p14ErrorCopy";
import {
  DEFAULT_SITE_DISPLAY_NAME,
  EMPTY_SITE_FILTERS,
  LISTING_REASON_SENTENCES,
  SITE_BADGES,
  type SiteBadgeKey,
  type SiteDirectoryRow,
  filterSiteRows,
  hasActiveSiteFilters,
  lifecycleBadgeKey,
  listingBadgeKeys,
  normalizeSiteSearch,
  reasonBadgeKey,
} from "../SiteDirectoryPanel";
import {
  type AssortmentItem,
  assortmentBadgeKeys,
  filterAssortment,
  isEffectiveAssortmentItem,
  moveProductId,
} from "../SiteAssortmentPanel";
import { INITIAL_LISTING, LISTING_BLOCKER_ORDER, type ListingFields } from "./siteReconciler";
import {
  SITE_WORKSPACE_COPY,
  buildAssortmentItems,
  buildSiteDirectoryRows,
  buildSitesIndexManifest,
  decodeListingSourceBytes,
  renameLocalSite,
  serializeSitesIndex,
  siteCommandErrorCopy,
  siteOverviewTotals,
  siteSwitchDecision,
  filterSiteRows as s2FilterSiteRows,
  EMPTY_SITE_FILTERS as S2_EMPTY_FILTERS,
} from "../SiteDirectoryPanel";
import { assortmentBadgeKeys as s2AssortmentBadgeKeys } from "../SiteAssortmentPanel";
import { SITE_FALLBACK_ERROR_COPY as S2_FALLBACK, formatSiteError as s2FormatSiteError } from "../p14ErrorCopy";
import { DEFAULT_SITE_ID as S2_DEFAULT_ID, viewSchema, type StudioState as S2State } from "./model";
import { createSeed } from "./seed";
import {
  archiveLocalSite,
  createLocalSite,
  readinessDedupeKeys,
  relistLocalSite,
  replaceLocalListingSource,
  restoreLocalSite,
  setSiteProductFlag,
} from "./store";

const listing = (patch: Partial<ListingFields>): ListingFields => ({ ...INITIAL_LISTING, ...patch });

const row = (patch: Partial<SiteDirectoryRow> & Pick<SiteDirectoryRow, "id" | "name" | "slug">): SiteDirectoryRow => ({
  isDefault: false,
  lifecycle: "active",
  listing: listing({}),
  blockers: [],
  readOnly: false,
  ...patch,
});

describe("M2 site error copy (S1 copy spec 4)", () => {
  it("covers exactly the 11 locked codes with three-part copy", () => {
    expect(SITE_ERROR_CODES).toEqual([
      "SLUG_DUPLICATE",
      "SITE_NOT_FOUND",
      "PERMISSION_DENIED",
      "VERSION_CONFLICT",
      "IDEMPOTENCY_KEY_CONFLICT",
      "STORAGE_BUDGET_EXCEEDED",
      "SITE_LIMIT_EXCEEDED",
      "VALIDATION_FAILED",
      "REVOKE_CONFLICT",
      "SITE_ALREADY_LISTED",
      "SITE_NOT_ELIGIBLE_FOR_LISTING",
    ]);
    expect(Object.keys(SITE_ERROR_PARTS).sort()).toEqual([...SITE_ERROR_CODES].sort());
    for (const code of SITE_ERROR_CODES) {
      const [what, why, next] = SITE_ERROR_PARTS[code];
      for (const part of [what, why, next]) {
        expect(part.trim()).toBe(part);
        expect(part.length).toBeGreaterThan(0);
        expect(part).not.toMatch(/[。]$/);
      }
      expect(renderSiteErrorCopy(code)).toBe(`${what}，${why}。${next}。`);
      expect(renderSiteErrorCopy(code)).not.toMatch(/[A-Z_]{4,}|https?:|\{|\}/);
    }
  });

  it("keeps the locked SLUG_DUPLICATE and SITE_NOT_FOUND strings verbatim", () => {
    expect(renderSiteErrorCopy("SLUG_DUPLICATE")).toBe(
      "站点信息未保存，当前租户下已有相同站点标识（slug），已填表单内容已保留。请更换为唯一的英文短横线标识后重新提交。",
    );
    expect(renderSiteErrorCopy("SITE_NOT_FOUND")).toBe(
      "无法访问所选站点，当前账号无法查看或操作该站点，原工作区内容未变。请返回站点目录选择可访问站点，或联系租户管理员确认授权。",
    );
  });

  it("maps codes only and never leaks the server message", () => {
    const secret = "tenant t-42 site s-9 does not exist in /var/data";
    const out = formatSiteError({ code: "SLUG_DUPLICATE", message: secret });
    expect(out).toBe(renderSiteErrorCopy("SLUG_DUPLICATE"));
    expect(out).not.toContain("t-42");
    expect(formatSiteError("SITE_NOT_FOUND")).toBe(renderSiteErrorCopy("SITE_NOT_FOUND"));
    expect(formatSiteError({ code: "WHATEVER", message: secret })).toBe(SITE_FALLBACK_ERROR_COPY);
    expect(formatSiteError(new Error(secret))).toBe(SITE_FALLBACK_ERROR_COPY);
    expect(formatSiteError(undefined)).toBe(SITE_FALLBACK_ERROR_COPY);
  });

  it("applies network, listing-source and manager-only precedence", () => {
    expect(formatSiteError({ code: "NETWORK_UNREACHABLE" })).toBe(SITE_NETWORK_ERROR_COPY);
    expect(formatSiteError({ code: "VERSION_CONFLICT" }, { listingSource: true })).toBe(
      LISTING_SOURCE_VERSION_CONFLICT_COPY,
    );
    expect(formatSiteError({ code: "VERSION_CONFLICT" })).toBe(renderSiteErrorCopy("VERSION_CONFLICT"));
    expect(formatSiteError({ code: "PERMISSION_DENIED" }, { managerOnly: true })).toBe(
      SITE_MANAGER_PERMISSION_DENIED_COPY,
    );
    expect(formatSiteError({ code: "PERMISSION_DENIED" })).toBe(renderSiteErrorCopy("PERMISSION_DENIED"));
    expect(isSiteErrorCode("SITE_LIMIT_EXCEEDED")).toBe(true);
    expect(isSiteErrorCode("NETWORK_UNREACHABLE")).toBe(false);
  });
});

describe("M2 badge table (S1 copy spec 2.3)", () => {
  const expected: Array<[SiteBadgeKey, string, string]> = [
    ["lifecycle:draft", "neutral", "pen"],
    ["lifecycle:active", "blue", "globe"],
    ["lifecycle:archived", "archived", "layers"],
    ["listing:listed", "teal", "check"],
    ["listing:unlisted", "neutral", "circle"],
    ["listing:delisted", "red", "alert"],
    ["listing:manualHold", "amber", "pause"],
    ["listing:relistRequired", "blue", "repeat"],
    ["reason:ARCHIVED", "archived", "layers"],
    ["reason:DRAFT_NOT_GENERATED", "amber", "pen"],
    ["reason:NO_READY_PRODUCT", "amber", "package"],
    ["reason:NO_SAVED_RELEASE", "amber", "clock"],
    ["reason:SOURCE_BLOCKED", "red", "alert"],
    ["flag:assigned", "neutral", "package"],
    ["flag:published", "teal", "check-square"],
    ["flag:excluded", "red", "x"],
    ["flag:featured", "purple", "sparkles"],
    ["flag:demoted", "amber", "clock"],
    ["tag:default", "indigo", "check-square"],
    ["tag:readOnly", "neutral", "help"],
  ];

  it.each(expected)("%s → %s / %s with a visible label", (key, variant, icon) => {
    expect(SITE_BADGES[key].variant).toBe(variant);
    expect(SITE_BADGES[key].icon).toBe(icon);
    expect(SITE_BADGES[key].label.length).toBeGreaterThan(0);
  });

  it("uses the locked fixed labels", () => {
    expect(SITE_BADGES["tag:default"].label).toBe("默认站点");
    expect(SITE_BADGES["tag:readOnly"].label).toBe("只读");
    expect(SITE_BADGES["flag:demoted"].label).toBe("未就绪·已排除");
    expect(DEFAULT_SITE_DISPLAY_NAME).toBe("默认站点");
  });

  it("has a reason sentence and badge for every blocker", () => {
    for (const blocker of LISTING_BLOCKER_ORDER) {
      expect(reasonBadgeKey(blocker)).toBe(`reason:${blocker}`);
      expect(LISTING_REASON_SENTENCES[blocker].length).toBeGreaterThan(0);
    }
    expect(LISTING_REASON_SENTENCES.MANUAL_HOLD.length).toBeGreaterThan(0);
    expect(LISTING_REASON_SENTENCES.RELIST_REQUIRED.length).toBeGreaterThan(0);
    expect(lifecycleBadgeKey("archived")).toBe("lifecycle:archived");
  });

  it("derives listing chips from listing fields", () => {
    expect(listingBadgeKeys(listing({ state: "listed" }))).toEqual(["listing:listed"]);
    expect(listingBadgeKeys(INITIAL_LISTING)).toEqual(["listing:unlisted"]);
    expect(listingBadgeKeys(listing({ state: "delisted", source: "manual", reason: "MANUAL_HOLD" }))).toEqual([
      "listing:manualHold",
    ]);
    expect(listingBadgeKeys(listing({ state: "delisted", source: "auto", reason: "NO_SAVED_RELEASE" }))).toEqual([
      "listing:delisted",
    ]);
    expect(listingBadgeKeys(listing({ state: "delisted", source: "auto", reason: "RELIST_REQUIRED" }))).toEqual([
      "listing:delisted",
      "listing:relistRequired",
    ]);
  });
});

describe("M2 site directory filters", () => {
  const rows = [
    row({ id: "site-default", name: "默认站点", slug: "default-site", isDefault: true }),
    row({ id: "s1", name: "华东旗舰店", slug: "east-flagship", listing: listing({ state: "listed" }) }),
    row({ id: "s2", name: "华南草稿", slug: "south-draft", lifecycle: "draft" }),
    row({ id: "s3", name: "旧版旗舰店", slug: "legacy-flagship", lifecycle: "archived" }),
  ];
  const ids = (list: SiteDirectoryRow[]) => list.map((r) => r.id);

  it("hides archived sites unless requested", () => {
    expect(ids(filterSiteRows(rows, EMPTY_SITE_FILTERS))).toEqual(["site-default", "s1", "s2"]);
    expect(ids(filterSiteRows(rows, { ...EMPTY_SITE_FILTERS, showArchived: true }))).toHaveLength(4);
    expect(ids(filterSiteRows(rows, { ...EMPTY_SITE_FILTERS, lifecycle: "archived" }))).toEqual(["s3"]);
  });

  it("searches Chinese names and slugs with NFKC normalisation", () => {
    expect(ids(filterSiteRows(rows, { ...EMPTY_SITE_FILTERS, query: " 旗舰 " }))).toEqual(["s1"]);
    expect(
      ids(filterSiteRows(rows, { ...EMPTY_SITE_FILTERS, query: "旗舰", showArchived: true })),
    ).toEqual(["s1", "s3"]);
    expect(ids(filterSiteRows(rows, { ...EMPTY_SITE_FILTERS, query: "ＥＡＳＴ" }))).toEqual(["s1"]);
    expect(normalizeSiteSearch("  Ａｂｃ ")).toBe("abc");
  });

  it("filters by lifecycle and listing state", () => {
    expect(ids(filterSiteRows(rows, { ...EMPTY_SITE_FILTERS, lifecycle: "draft" }))).toEqual(["s2"]);
    expect(ids(filterSiteRows(rows, { ...EMPTY_SITE_FILTERS, listing: "listed" }))).toEqual(["s1"]);
    expect(hasActiveSiteFilters(EMPTY_SITE_FILTERS)).toBe(false);
    expect(hasActiveSiteFilters({ ...EMPTY_SITE_FILTERS, query: "华" })).toBe(true);
  });
});

describe("M2 per-site assortment", () => {
  const item = (productId: string, patch: Partial<AssortmentItem> = {}): AssortmentItem => ({
    productId,
    name: `商品${productId}`,
    ready: true,
    flag: { productId, publicationState: "assigned", featured: false },
    ...patch,
  });

  it("reorders without mutation and clamps at the ends", () => {
    const ids = Object.freeze(["a", "b", "c"]) as readonly string[];
    expect(moveProductId(ids, "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveProductId(ids, "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveProductId(ids, "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveProductId(ids, "c", 1)).toEqual(["a", "b", "c"]);
    expect(moveProductId(ids, "zz", 1)).toEqual(["a", "b", "c"]);
    expect(ids).toEqual(["a", "b", "c"]);
  });

  it("derives flags, featured and demoted chips", () => {
    expect(assortmentBadgeKeys(item("1"))).toEqual(["flag:assigned"]);
    expect(
      assortmentBadgeKeys(item("2", { flag: { productId: "2", publicationState: "published", featured: true } })),
    ).toEqual(["flag:published", "flag:featured"]);
    expect(
      assortmentBadgeKeys(item("3", { flag: { productId: "3", publicationState: "excluded", featured: true } })),
    ).toEqual(["flag:excluded"]);
    expect(assortmentBadgeKeys(item("4", { ready: false }))).toEqual(["flag:assigned", "flag:demoted"]);
    expect(isEffectiveAssortmentItem(item("4", { ready: false }))).toBe(false);
    expect(
      isEffectiveAssortmentItem(item("5", { flag: { productId: "5", publicationState: "excluded", featured: false } })),
    ).toBe(false);
    expect(isEffectiveAssortmentItem(item("6"))).toBe(true);
  });

  it("filters by Chinese name and state", () => {
    const items = [
      item("1"),
      item("2", { flag: { productId: "2", publicationState: "published", featured: true } }),
      item("3", { ready: false }),
    ];
    expect(filterAssortment(items, "商品2", "all").map((i) => i.productId)).toEqual(["2"]);
    expect(filterAssortment(items, "", "featured").map((i) => i.productId)).toEqual(["2"]);
    expect(filterAssortment(items, "", "demoted").map((i) => i.productId)).toEqual(["3"]);
    expect(filterAssortment(items, "", "all")).toHaveLength(3);
  });
});

// ===========================================================================
// M2-S7 Slice 2 wiring (a1-converged.md L153).

const S2_NOW = "2026-12-12T00:00:00.000Z";

function s2WithSite(productIds: string[] = [], slug = "east-shop", name = "华东旗舰店"): S2State {
  const seed = createSeed();
  const result = createLocalSite(
    seed,
    { id: "site-east", slug, name, draft: { ...structuredClone(seed.site), productIds, generated: false } },
    S2_NOW,
  );
  if (!result.ok) throw new Error(result.code);
  return result.state;
}

function s2Expect<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  expect(result.ok).toBe(true);
  return result as Extract<T, { ok: true }>;
}

describe("M2-S7 slice 2: routes and directory rows", () => {
  it("keeps exactly six top-level routes", () => {
    expect(viewSchema.options).toEqual(["overview", "products", "site", "automations", "tasks", "cloud"]);
  });

  it("builds rows with site-default first and supports Chinese / NFKC search", () => {
    const rows = buildSiteDirectoryRows(s2WithSite(), S2_NOW);
    expect(rows.map((r) => r.id)).toEqual([S2_DEFAULT_ID, "site-east"]);
    expect(rows[0].isDefault).toBe(true);
    expect(rows[1]).toMatchObject({ name: "华东旗舰店", slug: "east-shop", lifecycle: "draft", readOnly: false });
    expect(s2FilterSiteRows(rows, { ...S2_EMPTY_FILTERS, query: "华东" }).map((r) => r.id)).toEqual(["site-east"]);
    expect(s2FilterSiteRows(rows, { ...S2_EMPTY_FILTERS, query: "ＥＡＳＴ" }).map((r) => r.id)).toEqual(["site-east"]);
    expect(s2FilterSiteRows(rows, { ...S2_EMPTY_FILTERS, lifecycle: "draft" }).length).toBeGreaterThan(0);
  });
});

describe("M2-S7 slice 2: create / rename / archive / restore / relist", () => {
  it("renames a site and refuses a duplicate slug with S1 copy", () => {
    const state = s2WithSite();
    const renamed = s2Expect(renameLocalSite(state, "site-east", { name: "华南店", slug: "south-shop" }, S2_NOW));
    const row = buildSiteDirectoryRows(renamed.state, S2_NOW).find((r) => r.id === "site-east");
    expect(row).toMatchObject({ name: "华南店", slug: "south-shop" });
    const second = s2Expect(createLocalSite(renamed.state, { id: "site-west", slug: "west-shop", draft: { ...structuredClone(renamed.state.site), productIds: [], generated: false } }, S2_NOW));
    const dup = renameLocalSite(second.state, "site-east", { name: "华南店", slug: "west-shop" }, S2_NOW);
    expect(dup).toMatchObject({ ok: false, code: "SITE_SLUG_TAKEN" });
    expect(siteCommandErrorCopy("SITE_SLUG_TAKEN")).toBe(s2FormatSiteError("SLUG_DUPLICATE"));
    expect(siteCommandErrorCopy("SITE_SLUG_TAKEN")).not.toBe(S2_FALLBACK);
    expect(siteCommandErrorCopy("SOMETHING_RAW")).toBe(S2_FALLBACK);
    expect(renameLocalSite(state, S2_DEFAULT_ID, { name: "主站", slug: "other-slug" }, S2_NOW)).toMatchObject({ ok: false, code: "VALIDATION_FAILED" });
  });

  it("archives (read-only) and restores a site", () => {
    const archived = s2Expect(archiveLocalSite(s2WithSite(), "site-east", S2_NOW));
    const row = buildSiteDirectoryRows(archived.state, S2_NOW).find((r) => r.id === "site-east");
    expect(row).toMatchObject({ lifecycle: "archived", readOnly: true });
    expect(renameLocalSite(archived.state, "site-east", { name: "x", slug: "east-shop" }, S2_NOW)).toMatchObject({ ok: false, code: "SITE_ARCHIVED" });
    const restored = s2Expect(restoreLocalSite(archived.state, "site-east", S2_NOW));
    expect(buildSiteDirectoryRows(restored.state, S2_NOW).find((r) => r.id === "site-east")?.readOnly).toBe(false);
  });

  it("re-list only accepts the literal confirm: true", () => {
    const state = s2WithSite();
    const rev = state.siteMetadata?.find((m) => m.siteId === "site-east")?.siteRevision ?? 0;
    expect(relistLocalSite(state, "site-east", { expectedRevision: rev, confirm: false }, S2_NOW).ok).toBe(false);
    expect(relistLocalSite(state, "site-east", { expectedRevision: rev, confirm: "true" }, S2_NOW).ok).toBe(false);
  });
});

describe("M2-S7 slice 2: listing-source file and sites-index.json manifest", () => {
  it("decodes strict UTF-8 JSON (BOM stripped) and rejects bad bytes / JSON", () => {
    const body = new TextEncoder().encode('{"schemaVersion":1,"revision":1,"sites":[{"siteId":"site-east","allowListing":false}]}');
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...body]);
    const parsed = decodeListingSourceBytes(withBom);
    expect(parsed.ok).toBe(true);
    expect(decodeListingSourceBytes(new Uint8Array([0xff, 0xfe, 0x7b]))).toEqual({ ok: false, code: "VALIDATION_FAILED" });
    expect(decodeListingSourceBytes(new TextEncoder().encode("{not json"))).toEqual({ ok: false, code: "VALIDATION_FAILED" });
    if (!parsed.ok) return;
    const replaced = s2Expect(replaceLocalListingSource(s2WithSite(), parsed.value, S2_NOW));
    expect(replaced.state.listingSource?.sites).toEqual([{ siteId: "site-east", allowListing: false }]);
    expect(replaceLocalListingSource(s2WithSite(), { schemaVersion: 1, revision: 1, sites: [{ siteId: "nope", allowListing: true }] }, S2_NOW).ok).toBe(false);
  });

  it("exports sites-index.json in the GET /sites/manifest shape: eligible sites, release fields, LF", () => {
    const state = s2WithSite();
    const manifest = buildSitesIndexManifest(state, S2_NOW);
    const eligible = new Set(
      buildSiteDirectoryRows(state, S2_NOW)
        .filter((r) => r.listing.state === "listed" && r.lifecycle !== "archived" && r.blockers.length === 0)
        .map((r) => r.id),
    );
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.sites.every((s) => eligible.has(s.siteId))).toBe(true);
    for (const s of manifest.sites) expect(Object.keys(s)).toEqual(["siteId", "slug", "name", "releaseId", "releaseVersion"]);
    const text = serializeSitesIndex(manifest);
    expect(text.endsWith("}\n") && !text.endsWith("\n\n")).toBe(true);
    expect(text.slice(0, -1)).not.toMatch(/\n|": /);
    expect(JSON.parse(text)).toEqual(manifest);
    expect(SITE_WORKSPACE_COPY.exportManifestSuccess(3)).toBe("已导出站点清单（sites-index.json），共包含 3 个已收录站点。");
  });

  it("serializes exactly like GET /sites/manifest: key order, slug then siteId, compact, one LF", () => {
    const text = serializeSitesIndex({
      schemaVersion: 1,
      sites: [
        { siteId: "s2", slug: "b-shop", name: "B", releaseId: "r2", releaseVersion: 2 },
        { siteId: "s9", slug: "a-shop", name: "Ä", releaseId: "r9", releaseVersion: 1 },
        { siteId: "s1", slug: "a-shop", name: "A", releaseId: "r1", releaseVersion: 3 },
      ],
    });
    expect(text).toBe(
      '{"schemaVersion":1,"sites":[' +
        '{"siteId":"s1","slug":"a-shop","name":"A","releaseId":"r1","releaseVersion":3},' +
        '{"siteId":"s9","slug":"a-shop","name":"Ä","releaseId":"r9","releaseVersion":1},' +
        '{"siteId":"s2","slug":"b-shop","name":"B","releaseId":"r2","releaseVersion":2}]}\n',
    );
  });
});

describe("M2-S7 slice 2: overview totals, readiness counts and linkedSiteId", () => {
  it("counts lifecycle totals, open readiness tasks per site and linked jumps", () => {
    const base = s2WithSite();
    const before = siteOverviewTotals(base, S2_NOW);
    expect(before.total).toBe(2);
    expect(before.active + before.draft + before.archived).toBe(2);
    const key = readinessDedupeKeys("site-east")[0];
    const state: S2State = {
      ...base,
      tasks: [
        ...base.tasks,
        { id: "t-s2-r", title: "补齐华东选品", source: "readiness", state: "todo", priority: "normal", dedupeKey: key, linkedSiteId: "site-east" },
        { id: "t-s2-done", title: "已完成", source: "readiness", state: "done", priority: "normal", dedupeKey: key, linkedSiteId: "site-east" },
        { id: "t-s2-ghost", title: "无效站点", source: "manual", state: "todo", priority: "normal", linkedSiteId: "site-missing" },
      ],
    };
    const totals = siteOverviewTotals(state, S2_NOW);
    const east = (t: typeof totals) => t.readiness.find((r) => r.siteId === "site-east")?.open ?? 0;
    expect(east(totals)).toBe(east(before) + 1);
    expect(totals.linked.filter((l) => l.taskId.startsWith("t-s2"))).toEqual([{ taskId: "t-s2-r", title: "补齐华东选品", siteId: "site-east" }]);
    const archived = s2Expect(archiveLocalSite(state, "site-east", S2_NOW));
    const after = siteOverviewTotals(archived.state, S2_NOW);
    expect(after.archived).toBe(1);
    expect(after.readiness.some((r) => r.siteId === "site-east")).toBe(false);
  });
});

describe("M2-S7 slice 2: dirty-switch decision and assortment wiring", () => {
  it("prompts Save / Discard / Cancel only when switching away from a dirty site", () => {
    expect(siteSwitchDecision("a", "a", true)).toBe("noop");
    expect(siteSwitchDecision("a", "b", false)).toBe("switch");
    expect(siteSwitchDecision("a", "b", true)).toBe("prompt");
  });

  it("builds ordered items, previews a reorder and reflects featured / excluded flags", () => {
    const seed = createSeed();
    const ids = seed.products.slice(0, 2).map((p) => p.id);
    expect(ids.length).toBe(2);
    const state = s2WithSite(ids);
    expect(buildAssortmentItems(state, "site-east").map((i) => i.productId)).toEqual(ids);
    expect(buildAssortmentItems(state, "site-east", [...ids].reverse()).map((i) => i.productId)).toEqual([...ids].reverse());
    const featured = s2Expect(setSiteProductFlag(state, "site-east", { productId: ids[1], publicationState: "assigned", featured: true }, S2_NOW));
    const excluded = s2Expect(setSiteProductFlag(featured.state, "site-east", { productId: ids[0], publicationState: "excluded", featured: false }, S2_NOW));
    const items = buildAssortmentItems(excluded.state, "site-east");
    expect(items[1].flag.featured).toBe(true);
    expect(items[0].flag.publicationState).toBe("excluded");
    expect(s2AssortmentBadgeKeys(items[0]).length).toBeGreaterThan(0);
    expect(buildAssortmentItems(excluded.state, "site-missing")).toEqual([]);
  });
});