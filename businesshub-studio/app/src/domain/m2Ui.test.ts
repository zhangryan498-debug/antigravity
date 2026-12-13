import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  SITE_DIALOG_COPY,
  SITE_DIRECTORY_COPY,
  SiteDirectoryPanel,
  SiteDirtySwitchDialog,
  enterModalFocus,
  handleSiteDialogKeyDown,
  siteDirtySwitchActions,
  siteEditFormName,
  trapTabKey,
} from "../SiteDirectoryPanel";
import { ASSORTMENT_COPY, SiteAssortmentPanel } from "../SiteAssortmentPanel";
import { findSiteMetadata, type Release } from "./model";
import { delistLocalSite } from "./store";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { persistThenApply, saveSiteOrder } from "../SiteDirectoryPanel";
import { RESERVED_SITE_SLUGS, findSite, listSites } from "./model";
import { loadState, saveState } from "./store";

// SSR has no portal support; render SiteDialog's portal content in place.
vi.mock("react-dom", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, createPortal: (node: unknown) => node };
});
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

  it("exports sites-index.json in the GET /sites/manifest shape: exactly the eligible sites, highest release, LF", () => {
    const state = m2ManifestFixture();
    const rows = new Map(buildSiteDirectoryRows(state, S2_NOW).map((r) => [r.id, r]));
    // The fixture really contains every exclusion cause and two eligible sites.
    expect(rows.get("site-arch")?.lifecycle).toBe("archived");
    expect(listingBadgeKeys(rows.get("site-hold")?.listing ?? INITIAL_LISTING)).toContain("listing:manualHold");
    expect(rows.get("site-veto")?.blockers).toContain("SOURCE_BLOCKED");
    expect(rows.get("site-raw")?.blockers).toEqual(expect.arrayContaining(["DRAFT_NOT_GENERATED", "NO_SAVED_RELEASE"]));
    for (const id of ["site-a", "site-b"]) {
      expect(rows.get(id)?.listing.state).toBe("listed");
      expect(rows.get(id)?.blockers).toEqual([]);
    }
    const manifest = buildSitesIndexManifest(state, S2_NOW);
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.sites.length).toBe(2);
    // slug ASC wins over siteId and insertion order; site-a exports its highest release (v3 of 1..3).
    expect(manifest.sites).toEqual([
      { siteId: "site-b", slug: "alpha-shop", name: "乙店", releaseId: "rel-site-b-v1", releaseVersion: 1 },
      { siteId: "site-a", slug: "beta-shop", name: "甲店", releaseId: "rel-site-a-v3", releaseVersion: 3 },
    ]);
    for (const s of manifest.sites) expect(Object.keys(s)).toEqual(["siteId", "slug", "name", "releaseId", "releaseVersion"]);
    const text = serializeSitesIndex(manifest);
    expect(text).toBe(
      '{"schemaVersion":1,"sites":[' +
        '{"siteId":"site-b","slug":"alpha-shop","name":"乙店","releaseId":"rel-site-b-v1","releaseVersion":1},' +
        '{"siteId":"site-a","slug":"beta-shop","name":"甲店","releaseId":"rel-site-a-v3","releaseVersion":3}]}\n',
    );
    expect(text).not.toContain("\r");
    expect(text.indexOf("\n")).toBe(text.length - 1);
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

// ===========================================================================
// M2-S7 Round 2 (m2-s7-review-role2.md items 1-3, a1-converged.md L153).

function m2Release(siteId: string, version: number, base: S2State): Release {
  return { id: `rel-${siteId}-v${version}`, version, createdAt: S2_NOW, site: structuredClone(base.site), products: [], siteId };
}

function m2Revision(state: S2State, siteId: string): number {
  const meta = findSiteMetadata(state, siteId);
  if (!meta) throw new Error(`no site metadata for ${siteId}`);
  return meta.siteRevision;
}

/** Two eligible sites (site-a holds releases v1..v3) plus one site per exclusion cause. */
function m2ManifestFixture(): S2State {
  const seed = createSeed();
  const ready = seed.products.filter((p) => p.status === "ready").map((p) => p.id);
  let state: S2State = {
    ...seed,
    releases: [
      m2Release("site-a", 1, seed),
      m2Release("site-a", 3, seed),
      m2Release("site-a", 2, seed),
      m2Release("site-b", 1, seed),
      m2Release("site-arch", 1, seed),
      m2Release("site-hold", 1, seed),
      m2Release("site-veto", 1, seed),
    ],
  };
  const add = (id: string, slug: string, name: string, generated: boolean) => {
    const draft = { ...structuredClone(seed.site), productIds: ready.slice(0, 1), generated };
    state = s2Expect(createLocalSite(state, { id, slug, name, draft }, S2_NOW)).state;
  };
  add("site-a", "beta-shop", "甲店", true);
  add("site-b", "alpha-shop", "乙店", true);
  add("site-arch", "arch-shop", "归档店", true);
  add("site-hold", "hold-shop", "暂停店", true);
  add("site-veto", "veto-shop", "禁收店", true);
  add("site-raw", "raw-shop", "未生成店", false);
  state = s2Expect(archiveLocalSite(state, "site-arch", S2_NOW)).state;
  state = s2Expect(delistLocalSite(state, "site-hold", m2Revision(state, "site-hold"), S2_NOW)).state;
  const source = { schemaVersion: 1, revision: 1, sites: [{ siteId: "site-veto", allowListing: false }] };
  state = s2Expect(replaceLocalListingSource(state, source, S2_NOW)).state;
  return state;
}

describe("M2-S7 r2 item 1: edit / rename keeps the stored site name", () => {
  it("pre-fills the site-default edit form with its stored name and keeps it across rows", () => {
    const state = s2WithSite();
    const defaultRow = buildSiteDirectoryRows(state, S2_NOW)[0];
    expect(defaultRow).toMatchObject({ id: S2_DEFAULT_ID, name: "NOMA", isDefault: true });
    expect(siteEditFormName(state, S2_DEFAULT_ID)).toBe("NOMA");
    const slug = defaultRow.slug;
    const renamed = s2Expect(renameLocalSite(state, S2_DEFAULT_ID, { name: "  主站 ", slug }, S2_NOW));
    expect(siteEditFormName(renamed.state, S2_DEFAULT_ID)).toBe("主站");
    expect(buildSiteDirectoryRows(renamed.state, S2_NOW)[0].name).toBe("主站");
    // Saving the untouched form exactly as openEdit pre-fills it keeps the name.
    const resaved = s2Expect(
      renameLocalSite(renamed.state, S2_DEFAULT_ID, { name: siteEditFormName(renamed.state, S2_DEFAULT_ID), slug }, S2_NOW),
    );
    expect(buildSiteDirectoryRows(resaved.state, S2_NOW)[0].name).toBe("主站");
    expect(siteEditFormName(state, "site-east")).toBe("华东旗舰店");
    expect(siteEditFormName(state, "site-missing")).toBe("");
  });

  it("rejects a blank or whitespace name on a non-default site with VALIDATION_FAILED", () => {
    const state = s2WithSite();
    for (const name of ["", "   ", "　"]) {
      const result = renameLocalSite(state, "site-east", { name, slug: "east-shop" }, S2_NOW);
      expect(result).toMatchObject({ ok: false, code: "VALIDATION_FAILED" });
      expect(result.state).toBe(state);
    }
    expect(buildSiteDirectoryRows(state, S2_NOW).find((r) => r.id === "site-east")?.name).toBe("华东旗舰店");
  });
});

describe("M2-S7 r2 item 3: confirmed and blocked re-list", () => {
  it("re-lists a manually held, otherwise eligible site with confirm: true and the current revision", () => {
    const state = m2ManifestFixture();
    const held = buildSiteDirectoryRows(state, S2_NOW).find((r) => r.id === "site-hold");
    expect(held?.listing).toMatchObject({ state: "delisted", source: "manual", reason: "MANUAL_HOLD" });
    expect(held?.blockers).toEqual([]);
    const rev = m2Revision(state, "site-hold");
    expect(relistLocalSite(state, "site-hold", { expectedRevision: rev + 1, confirm: true }, S2_NOW).ok).toBe(false);
    const relisted = s2Expect(relistLocalSite(state, "site-hold", { expectedRevision: rev, confirm: true }, S2_NOW));
    const after = buildSiteDirectoryRows(relisted.state, S2_NOW).find((r) => r.id === "site-hold");
    expect(after?.listing.state).toBe("listed");
    expect(listingBadgeKeys(after?.listing ?? INITIAL_LISTING)).toEqual(["listing:listed"]);
    expect(buildSitesIndexManifest(relisted.state, S2_NOW).sites.map((s) => s.siteId)).toEqual([
      "site-b",
      "site-a",
      "site-hold",
    ]);
  });

  it("refuses a confirmed re-list with SITE_NOT_ELIGIBLE_FOR_LISTING while a live blocker remains", () => {
    const state = m2ManifestFixture();
    const vetoed = buildSiteDirectoryRows(state, S2_NOW).find((r) => r.id === "site-veto");
    expect(vetoed?.listing.state).toBe("delisted");
    expect(vetoed?.blockers).toEqual(["SOURCE_BLOCKED"]);
    const blocked = relistLocalSite(state, "site-veto", { expectedRevision: m2Revision(state, "site-veto"), confirm: true }, S2_NOW);
    expect(blocked).toMatchObject({ ok: false, code: "SITE_NOT_ELIGIBLE_FOR_LISTING" });
    expect(buildSitesIndexManifest(state, S2_NOW).sites.some((s) => s.siteId === "site-veto")).toBe(false);
  });
});

const m2Noop = () => {};
const m2TestIds = (html: string, ids: readonly string[]) => ids.filter((id) => html.includes(`data-testid="${id}"`));
const m2Button = (html: string, label: string) => html.includes(`${label}</button>`);

type M2DirectoryProps = Parameters<typeof SiteDirectoryPanel>[0];
function m2Directory(patch: Partial<M2DirectoryProps> = {}): string {
  const props: M2DirectoryProps = {
    rows: [],
    status: "ready",
    permissions: { canCreate: true, canManageLifecycle: true, canManageListing: true },
    onRefresh: m2Noop,
    onRetry: m2Noop,
    onCreate: m2Noop,
    onEdit: m2Noop,
    onSwitch: m2Noop,
    onArchive: m2Noop,
    onRestore: m2Noop,
    onDelist: m2Noop,
    onRelist: m2Noop,
    ...patch,
  };
  return renderToStaticMarkup(createElement(SiteDirectoryPanel, props));
}

const M2_DIRECTORY_STATES = [
  "site-directory-empty",
  "site-directory-no-match",
  "site-directory-denied",
  "site-directory-retry",
  "site-directory-read-only",
] as const;
const M2_SECRET_ROWS = [
  row({ id: "site-secret-9", name: "机密旗舰店", slug: "secret-flagship", listing: listing({ state: "listed" }) }),
  row({ id: "site-hidden-2", name: "内部草稿站", slug: "hidden-draft", lifecycle: "draft" }),
];

describe("M2-S7 r2 item 3: SiteDirectoryPanel S1 states", () => {
  const copy = SITE_DIRECTORY_COPY;

  it("loading: busy skeleton and refresh, no rows and no other state", () => {
    const html = m2Directory({ status: "loading", rows: M2_SECRET_ROWS });
    expect(m2TestIds(html, M2_DIRECTORY_STATES)).toEqual([]);
    expect(html).toContain('class="async-pending site-directory-skeleton" aria-busy="true"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-busy="true"/);
    expect(html).not.toContain("data-site-id");
  });

  it("empty: empty state with the create action only for managers", () => {
    const html = m2Directory();
    expect(m2TestIds(html, M2_DIRECTORY_STATES)).toEqual(["site-directory-empty"]);
    expect(html).toContain(copy.emptyTitle);
    expect(m2Button(html, copy.create)).toBe(true);
    const viewer = m2Directory({ permissions: { canCreate: false, canManageLifecycle: false, canManageListing: false } });
    expect(m2Button(viewer, copy.create)).toBe(false);
  });

  it("no-match: rows exist but none are visible, with a clear-filters action", () => {
    const html = m2Directory({ rows: [row({ id: "site-old", name: "旧站", slug: "old-site", lifecycle: "archived", readOnly: true })] });
    expect(m2TestIds(html, M2_DIRECTORY_STATES)).toEqual(["site-directory-no-match"]);
    expect(html).toContain(copy.noMatchTitle);
    expect(m2Button(html, copy.clearFilters)).toBe(true);
    expect(html).not.toContain("data-site-id");
  });

  it("denied: uniform non-disclosure, zero leaked site ids, names or slugs", () => {
    const html = m2Directory({ status: "denied", rows: M2_SECRET_ROWS, readOnly: true, onBackToDirectory: m2Noop });
    expect(m2TestIds(html, M2_DIRECTORY_STATES)).toEqual(["site-directory-denied"]);
    expect(html).toContain(copy.deniedTitle);
    expect(html).toContain(copy.deniedDescription);
    expect(m2Button(html, copy.deniedNextStep)).toBe(true);
    for (const secret of M2_SECRET_ROWS) {
      for (const value of [secret.id, secret.name, secret.slug]) expect(html).not.toContain(value);
    }
    expect(html).not.toContain("data-site-id");
    // Same bytes whether the hidden directory has rows or not.
    expect(html).toBe(m2Directory({ status: "denied", rows: [], readOnly: true, onBackToDirectory: m2Noop }));
  });

  it("readOnly: notice, rows stay browsable, no create / edit / listing / lifecycle actions", () => {
    const full = m2Directory({ rows: M2_SECRET_ROWS });
    for (const label of [copy.create, copy.edit, copy.delist, copy.archive]) expect(m2Button(full, label)).toBe(true);
    const html = m2Directory({ rows: M2_SECRET_ROWS, readOnly: true });
    expect(m2TestIds(html, M2_DIRECTORY_STATES)).toEqual(["site-directory-read-only"]);
    expect(html).toContain(copy.readOnlyTitle);
    expect(html).toContain('data-site-id="site-secret-9"');
    for (const label of [copy.create, copy.edit, copy.delist, copy.archive, copy.relist, copy.restore]) {
      expect(m2Button(html, label)).toBe(false);
    }
    expect(m2Button(html, copy.switchSite)).toBe(true);
  });

  it("error: alert with a retry affordance and no rows", () => {
    const html = m2Directory({ status: "error", rows: M2_SECRET_ROWS });
    expect(m2TestIds(html, M2_DIRECTORY_STATES)).toEqual(["site-directory-retry"]);
    expect(html).toContain('role="alert"');
    expect(html).toContain(copy.retryTitle);
    expect(m2Button(html, copy.retryCta)).toBe(true);
    expect(html).not.toContain("data-site-id");
  });
});

type M2AssortmentProps = Parameters<typeof SiteAssortmentPanel>[0];
function m2Assortment(patch: Partial<M2AssortmentProps> = {}): string {
  const props: M2AssortmentProps = {
    items: [],
    status: "ready",
    onReorder: m2Noop,
    onFlagChange: m2Noop,
    onAdd: m2Noop,
    onSave: m2Noop,
    ...patch,
  };
  return renderToStaticMarkup(createElement(SiteAssortmentPanel, props));
}

const M2_ASSORTMENT_STATES = [
  "site-assortment-empty",
  "site-assortment-no-match",
  "site-assortment-denied",
  "site-assortment-retry",
  "site-assortment-read-only",
] as const;
const M2_SECRET_ITEMS: AssortmentItem[] = [
  { productId: "prod-secret-1", name: "机密商品甲", ready: true, flag: { productId: "prod-secret-1", publicationState: "assigned", featured: false } },
];

describe("M2-S7 r2 item 3: SiteAssortmentPanel S1 states", () => {
  const copy = ASSORTMENT_COPY;

  it("loading: busy skeleton, no items and no other state", () => {
    const html = m2Assortment({ status: "loading", items: M2_SECRET_ITEMS });
    expect(m2TestIds(html, M2_ASSORTMENT_STATES)).toEqual([]);
    expect(html).toContain('class="async-pending site-assortment-skeleton" aria-busy="true"');
    expect(html).not.toContain("机密商品甲");
  });

  it("empty: empty state with the add action only when editable", () => {
    const html = m2Assortment();
    expect(m2TestIds(html, M2_ASSORTMENT_STATES)).toEqual(["site-assortment-empty"]);
    expect(html).toContain(copy.emptyTitle);
    expect(m2Button(html, copy.add)).toBe(true);
    expect(m2Button(m2Assortment({ readOnly: true }), copy.add)).toBe(false);
  });

  it("no-match: items exist but the filter hides them, with a reset action", () => {
    const html = m2Assortment({ items: M2_SECRET_ITEMS, initialQuery: "不存在的商品" });
    expect(m2TestIds(html, M2_ASSORTMENT_STATES)).toEqual(["site-assortment-no-match"]);
    expect(html).toContain(copy.noMatchTitle);
    expect(m2Button(html, copy.resetFilters)).toBe(true);
    expect(html).not.toContain("data-product-id");
  });

  it("denied: uniform non-disclosure, zero leaked product ids or names", () => {
    const html = m2Assortment({ status: "denied", items: M2_SECRET_ITEMS, onBackToDirectory: m2Noop });
    expect(m2TestIds(html, M2_ASSORTMENT_STATES)).toEqual(["site-assortment-denied"]);
    expect(html).toContain(copy.deniedTitle);
    expect(m2Button(html, copy.deniedNextStep)).toBe(true);
    expect(html).not.toContain("prod-secret-1");
    expect(html).not.toContain("机密商品甲");
    expect(html).toBe(m2Assortment({ status: "denied", items: [], onBackToDirectory: m2Noop }));
  });

  it("readOnly: notice and items stay visible", () => {
    const html = m2Assortment({ items: M2_SECRET_ITEMS, readOnly: true });
    expect(m2TestIds(html, M2_ASSORTMENT_STATES)).toEqual(["site-assortment-read-only"]);
    expect(html).toContain(copy.readOnlyTitle);
    expect(html).toContain("机密商品甲");
  });

  it("saveFailed: alert with a retry affordance", () => {
    const html = m2Assortment({ items: M2_SECRET_ITEMS, saveFailed: true });
    expect(m2TestIds(html, M2_ASSORTMENT_STATES)).toEqual(["site-assortment-retry"]);
    expect(html).toContain(copy.retryTitle);
    expect(m2Button(html, copy.retryCta)).toBe(true);
    expect(m2TestIds(m2Assortment({ items: M2_SECRET_ITEMS }), M2_ASSORTMENT_STATES)).toEqual([]);
  });
});

type M2FakeElement = { id: string; focus: () => void };

describe("M2-S7 r2 item 3: dialog focus trap, Esc, focus restore and dirty switch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function focusFixture(count: number) {
    const doc: { activeElement: unknown } = { activeElement: null };
    const items = Array.from({ length: count }, (_, i) => {
      const el: M2FakeElement = { id: `f${i}`, focus: () => { doc.activeElement = el; } };
      return el;
    });
    const container = {
      querySelectorAll: () => items,
      contains: (node: unknown) => items.some((item) => item === node),
    } as unknown as HTMLElement;
    vi.stubGlobal("document", doc);
    return { doc, items, container };
  }
  const keyEvent = (key: string, shiftKey = false) => ({ key, shiftKey, preventDefault: vi.fn(), stopPropagation: vi.fn() });

  it("trapTabKey wraps Tab last -> first and Shift+Tab first -> last", () => {
    const { doc, items, container } = focusFixture(3);
    items[2].focus();
    const tab = keyEvent("Tab");
    expect(trapTabKey(tab, container)).toBe(true);
    expect(tab.preventDefault).toHaveBeenCalledTimes(1);
    expect(doc.activeElement).toBe(items[0]);
    const back = keyEvent("Tab", true);
    expect(trapTabKey(back, container)).toBe(true);
    expect(back.preventDefault).toHaveBeenCalledTimes(1);
    expect(doc.activeElement).toBe(items[2]);
    items[1].focus();
    const middle = keyEvent("Tab");
    expect(trapTabKey(middle, container)).toBe(false);
    expect(middle.preventDefault).not.toHaveBeenCalled();
    expect(doc.activeElement).toBe(items[1]);
  });

  it("trapTabKey clamps focus that escaped the container back inside", () => {
    const { doc, items, container } = focusFixture(2);
    doc.activeElement = { id: "outside" };
    expect(trapTabKey(keyEvent("Tab"), container)).toBe(true);
    expect(doc.activeElement).toBe(items[0]);
    doc.activeElement = { id: "outside" };
    expect(trapTabKey(keyEvent("Tab", true), container)).toBe(true);
    expect(doc.activeElement).toBe(items[1]);
  });

  it("trapTabKey swallows Tab with no focusable element and ignores other keys", () => {
    const { container } = focusFixture(0);
    const tab = keyEvent("Tab");
    expect(trapTabKey(tab, container)).toBe(true);
    expect(tab.preventDefault).toHaveBeenCalledTimes(1);
    const other = keyEvent("Enter");
    expect(trapTabKey(other, container)).toBe(false);
    expect(other.preventDefault).not.toHaveBeenCalled();
    expect(trapTabKey(keyEvent("Tab"), null)).toBe(false);
  });

  it("SiteDialog Esc cancels with preventDefault + stopPropagation; Tab stays trapped", () => {
    const { doc, items, container } = focusFixture(2);
    items[1].focus();
    const onCancel = vi.fn();
    const esc = keyEvent("Escape");
    handleSiteDialogKeyDown(esc, container, onCancel);
    expect(esc.preventDefault).toHaveBeenCalledTimes(1);
    expect(esc.stopPropagation).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(doc.activeElement).toBe(items[1]);
    const tab = keyEvent("Tab");
    handleSiteDialogKeyDown(tab, container, onCancel);
    expect(doc.activeElement).toBe(items[0]);
    expect(tab.stopPropagation).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("useModalFocus inerts the shell, focuses the initial control and restores the opener on close", () => {
    const attrs = new Set<string>();
    const shell = { setAttribute: (name: string) => attrs.add(name), removeAttribute: (name: string) => attrs.delete(name) };
    const doc = {
      activeElement: null as unknown,
      body: { style: { overflow: "auto" } },
      querySelector: (selector: string) => (selector === ".app-shell" ? shell : null),
    };
    const focusable = (id: string) => {
      const el: M2FakeElement = { id, focus: () => { doc.activeElement = el; } };
      return el;
    };
    const asDoc = doc as unknown as Parameters<typeof enterModalFocus>[0];
    const asEl = (el: M2FakeElement) => el as unknown as HTMLElement;
    const opener = focusable("opener");
    const dialog = focusable("dialog");
    const save = focusable("save");
    opener.focus();
    const close = enterModalFocus(asDoc, asEl(dialog), asEl(save));
    expect(attrs.has("inert")).toBe(true);
    expect(doc.body.style.overflow).toBe("hidden");
    expect(doc.activeElement).toBe(save);
    close();
    expect(attrs.has("inert")).toBe(false);
    expect(doc.body.style.overflow).toBe("auto");
    expect(doc.activeElement).toBe(opener);
    const closeBare = enterModalFocus(asDoc, asEl(dialog));
    expect(doc.activeElement).toBe(dialog);
    closeBare();
    expect(doc.activeElement).toBe(opener);
  });

  it("SiteDirtySwitchDialog renders Save / Discard / Cancel in a labelled modal and maps each action", () => {
    const calls: string[] = [];
    const handlers = {
      onSave: () => calls.push("save"),
      onDiscard: () => calls.push("discard"),
      onCancel: () => calls.push("cancel"),
    };
    const copy = SITE_DIALOG_COPY.dirtySwitch;
    const actions = siteDirtySwitchActions(handlers);
    expect(actions.map((a) => [a.key, a.label, a.disabled])).toEqual([
      ["cancel", "取消", false],
      ["discard", "放弃更改并切换", false],
      ["save", "保存并切换", false],
    ]);
    for (const action of actions) action.onClick();
    expect(calls).toEqual(["cancel", "discard", "save"]);
    expect(siteDirtySwitchActions({ ...handlers, saving: true }).map((a) => a.disabled)).toEqual([false, true, true]);

    vi.stubGlobal("document", { body: {} });
    const html = renderToStaticMarkup(createElement(SiteDirtySwitchDialog, handlers));
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('data-testid="site-dirty-switch-dialog"');
    const labelledBy = /aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(labelledBy).toBeTruthy();
    expect(html).toContain(`<h2 id="${labelledBy}">${copy.title}</h2>`);
    const order = [copy.cancel, copy.discard, copy.save].map((label) => html.indexOf(`${label}</button>`));
    expect(order.every((index) => index > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const busy = renderToStaticMarkup(createElement(SiteDirtySwitchDialog, { ...handlers, saving: true }));
    expect(busy).toContain('aria-busy="true"');
    expect(busy.match(/disabled=""/g)?.length).toBe(2);
  });
});
// ---------------------------------------------------------------------------
// M2-S7 Round 3 · Role 1 R1#1 / R1#3 / R1#5 regressions.

const R3_NOW = "2026-12-12T00:00:00.000Z";

function r3MemoryStorage(failing: () => boolean = () => false) {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failing()) throw new Error("QuotaExceededError");
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

function r3WithEast(): S2State {
  const seed = createSeed();
  const created = createLocalSite(
    seed,
    {
      id: "site-east",
      slug: "east-shop",
      name: "东区店",
      draft: { ...structuredClone(seed.site), productIds: [], generated: false },
    },
    R3_NOW,
  );
  if (!created.ok) throw new Error("createLocalSite failed: " + created.code);
  return created.state;
}

describe("M2-S7 R1#1 · reserved slugs on sibling rename", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects both reserved names with SITE_SLUG_TAKEN and leaves state unchanged", () => {
    const state = r3WithEast();
    const snapshot = structuredClone(state);
    expect([...RESERVED_SITE_SLUGS].sort()).toEqual(["default-site", "site-default"]);
    for (const slug of RESERVED_SITE_SLUGS) {
      const result = renameLocalSite(state, "site-east", { name: "东区店", slug }, R3_NOW);
      expect(result).toEqual({ ok: false, code: "SITE_SLUG_TAKEN", state });
      expect(result.state).toBe(state);
    }
    expect(state).toEqual(snapshot);
    expect(findSite(state, "site-east")?.slug).toBe("east-shop");
  });

  it("keeps site-default on its fixed slug", () => {
    const state = r3WithEast();
    const fixed = findSite(state, S2_DEFAULT_ID)?.slug ?? "";
    expect(renameLocalSite(state, S2_DEFAULT_ID, { name: "总店", slug: fixed }, R3_NOW).ok).toBe(true);
    expect(
      renameLocalSite(state, S2_DEFAULT_ID, { name: "总店", slug: "east-store" }, R3_NOW),
    ).toMatchObject({ ok: false, code: "VALIDATION_FAILED" });
  });

  it("a valid sibling rename survives saveState/loadState with memory-only storage", () => {
    vi.stubGlobal("window", { localStorage: r3MemoryStorage() });
    const renamed = renameLocalSite(
      r3WithEast(),
      "site-east",
      { name: "东区旗舰", slug: "east-store" },
      R3_NOW,
    );
    expect(renamed.ok).toBe(true);
    saveState(renamed.state, R3_NOW);
    const east = listSites(loadState()).find((site) => site.id === "site-east");
    expect(east?.slug).toBe("east-store");
  });
});

describe("M2-S7 R1#3 · persist-first SiteWorkspace commits", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("persistThenApply applies only after a successful save", () => {
    const calls: string[] = [];
    const save = (ok: boolean) => () => {
      calls.push("save");
      return ok;
    };
    const apply = () => {
      calls.push("apply");
    };
    expect(persistThenApply(1, save(false), apply)).toBe(false);
    expect(calls).toEqual(["save"]);
    expect(persistThenApply(2, save(true), apply)).toBe(true);
    expect(calls).toEqual(["save", "save", "apply"]);
  });

  it("a throwing storage write keeps manifest, listing, active site and the dirty order; a retry applies once", () => {
    let failing = true;
    const storage = r3MemoryStorage(() => failing);
    vi.stubGlobal("window", { localStorage: storage });
    const before = r3WithEast();
    let studio = before;
    let applied = 0;
    // Same shape as App's commitPersistFirst: attemptSave inside persistThenApply, then setStudio.
    const onCommit = (next: S2State) =>
      persistThenApply(
        next,
        (candidate) => {
          try {
            saveState(candidate, R3_NOW);
            return true;
          } catch {
            return false;
          }
        },
        (candidate) => {
          studio = candidate;
          applied += 1;
        },
      );
    const activeId = S2_DEFAULT_ID;
    const manifestBefore = serializeSitesIndex(buildSitesIndexManifest(before, R3_NOW));
    const rowsBefore = buildSiteDirectoryRows(before, R3_NOW);
    const activeBefore = structuredClone(findSite(before, activeId));
    const order = before.products.slice(0, 3).map((product) => product.id).reverse();
    expect(order.length).toBeGreaterThan(1);

    // A refused run() command (re-slug) and a refused order save leave studio untouched.
    const rename = renameLocalSite(studio, "site-east", { name: "东区旗舰", slug: "east-store" }, R3_NOW);
    expect(rename.ok).toBe(true);
    expect(onCommit(rename.state)).toBe(false);
    const refused = saveSiteOrder(studio, activeId, order, onCommit, R3_NOW);
    expect(refused).toEqual({ ok: false, pendingOrder: order, errorCode: null });
    expect(studio).toBe(before);
    expect(applied).toBe(0);
    expect(storage.map.size).toBe(0);
    expect(serializeSitesIndex(buildSitesIndexManifest(studio, R3_NOW))).toBe(manifestBefore);
    expect(buildSiteDirectoryRows(studio, R3_NOW)).toEqual(rowsBefore);
    expect(findSite(studio, activeId)).toEqual(activeBefore);

    failing = false;
    if (refused.ok) throw new Error("unreachable");
    const retried = saveSiteOrder(studio, activeId, refused.pendingOrder, onCommit, R3_NOW);
    expect(retried).toEqual({ ok: true });
    expect(applied).toBe(1);
    expect(findSite(studio, activeId)?.draft.productIds).toEqual(order);
    expect(findSite(loadState(), activeId)?.draft.productIds).toEqual(order);
  });

  it("App passes commitPersistFirst (not commit) to SiteWorkspace via persistThenApply", async () => {
    const NODE_FS = "node:fs";
    const fs = (await import(/* @vite-ignore */ NODE_FS)) as {
      readFileSync(path: URL, encoding: "utf8"): string;
    };
    const app = fs.readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
    const workspace = /<SiteWorkspace\b[\s\S]*?\/>/.exec(app)?.[0] ?? "";
    // Role 2 r1 R2: the SiteWorkspace commit persists first (commitPersistFirst), then syncs the revision.
    expect(workspace).toMatch(/onCommit=\{commitSiteWorkspace\}/);
    expect(app).toMatch(/const commitSiteWorkspace = \(next: StudioState\): boolean => \{\s+if \(!commitPersistFirst\(next\)\) return false;/);
    expect(workspace).not.toMatch(/onCommit=\{commit\}/);
    const body = /const commitPersistFirst = [\s\S]*?\n {2}(?:const |\/\/)/.exec(app)?.[0] ?? "";
    expect(body).toMatch(/persistThenApply\(/);
    expect(body).not.toMatch(/setStudio\(/);
  });
});

type R3KeyRow = {
  type: unknown;
  props: {
    "data-product-id"?: string;
    onKeyDown?: (event: unknown) => void;
    children?: ReactNode;
  };
};

/** SSR-renders the real panel (hooks run) and returns its rendered <li data-product-id> rows. */
function r3AssortmentRows(patch: Partial<M2AssortmentProps>): Map<string, R3KeyRow> {
  const trees: ReactNode[] = [];
  const keep = (tree: ReactNode) => {
    trees.push(tree);
  };
  const props: M2AssortmentProps = {
    items: [],
    status: "ready",
    onReorder: m2Noop,
    onFlagChange: m2Noop,
    onAdd: m2Noop,
    onSave: m2Noop,
    ...patch,
  };
  function Capture(): ReactElement {
    const tree = SiteAssortmentPanel(props);
    keep(tree);
    return tree;
  }
  renderToStaticMarkup(createElement(Capture));
  const rows = new Map<string, R3KeyRow>();
  const walk = (node: ReactNode): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!isValidElement(node)) return;
    const el = node as unknown as R3KeyRow;
    const id = el.props["data-product-id"];
    if (el.type === "li" && typeof id === "string") rows.set(id, el);
    walk(el.props.children);
  };
  trees.forEach(walk);
  return rows;
}

describe("M2-S7 R1#5 · Alt+Arrow on the rendered assortment row", () => {
  const items = ["a", "b", "c"].map(
    (productId): AssortmentItem => ({
      productId,
      name: "商品" + productId,
      ready: true,
      flag: { productId, publicationState: "assigned", featured: false },
    }),
  );

  const press = (
    patch: Partial<M2AssortmentProps>,
    productId: string,
    key: string,
    altKey = true,
  ) => {
    const onReorder = vi.fn();
    const row = r3AssortmentRows({ items, onReorder, ...patch }).get(productId);
    expect(row?.props.onKeyDown).toBeTypeOf("function");
    const event = { key, altKey, preventDefault: vi.fn() };
    row?.props.onKeyDown?.(event);
    return { onReorder, event };
  };

  it("Alt+ArrowUp and Alt+ArrowDown emit the expected order exactly once", () => {
    const up = press({}, "b", "ArrowUp");
    expect(up.onReorder).toHaveBeenCalledTimes(1);
    expect(up.onReorder).toHaveBeenCalledWith(["b", "a", "c"]);
    expect(up.event.preventDefault).toHaveBeenCalledTimes(1);
    const down = press({}, "b", "ArrowDown");
    expect(down.onReorder).toHaveBeenCalledTimes(1);
    expect(down.onReorder).toHaveBeenCalledWith(["a", "c", "b"]);
  });

  it("boundary moves and arrows without Alt preserve the order", () => {
    expect(press({}, "a", "ArrowUp").onReorder).not.toHaveBeenCalled();
    expect(press({}, "c", "ArrowDown").onReorder).not.toHaveBeenCalled();
    expect(press({}, "b", "ArrowUp", false).onReorder).not.toHaveBeenCalled();
  });

  it("filtered and read-only rows ignore the shortcuts", () => {
    const patches: Partial<M2AssortmentProps>[] = [{ readOnly: true }, { initialQuery: "商品b" }];
    for (const patch of patches) {
      for (const key of ["ArrowUp", "ArrowDown"]) {
        const { onReorder, event } = press(patch, "b", key);
        expect(onReorder).not.toHaveBeenCalled();
        expect(event.preventDefault).not.toHaveBeenCalled();
      }
    }
  });
});

// M2-S7 R1#2 (A1 L35-46): the listing-source file is staged and replaces only
// on explicit confirmation, validated against the then-current committed state.
import {
  LISTING_SOURCE_CONFIRM_COPY,
  ListingSourceConfirmDialog,
  createListingSourceImport,
  type ListingSourceImportView,
} from "../SiteDirectoryPanel";
import { LISTING_SOURCE_READ_FAILED_COPY } from "../p14ErrorCopy";

const R2_NOW = "2026-12-12T00:00:00.000Z";
const r2Source = (revision: number, allowListing = false) => ({
  schemaVersion: 1,
  revision,
  sites: [{ siteId: "site-east", allowListing }],
});
const r2Bytes = (body: unknown): ArrayBuffer =>
  new TextEncoder().encode(JSON.stringify(body)).slice().buffer as ArrayBuffer;
const r2File = (name: string, body: unknown) => ({
  name,
  arrayBuffer: () => Promise.resolve(r2Bytes(body)),
});
function r2Deferred(name: string) {
  let settle!: { resolve: (b: ArrayBuffer) => void; reject: (e: unknown) => void };
  const promise = new Promise<ArrayBuffer>((resolve, reject) => {
    settle = { resolve, reject };
  });
  return {
    file: { name, arrayBuffer: () => promise },
    resolve: (body: unknown) => settle.resolve(r2Bytes(body)),
    reject: (error: unknown) => settle.reject(error),
  };
}
/** The real controller plus a persist-first commit stand-in that counts writes. */
function r2Harness(initial: S2State = s2WithSite()) {
  const views: ListingSourceImportView[] = [];
  const h = {
    studio: initial,
    writes: 0,
    refuse: false,
    views,
    ctrl: createListingSourceImport((view) => views.push(view)),
    onCommit: (next: S2State): boolean => {
      if (h.refuse) return false;
      h.studio = next;
      h.writes += 1;
      return true;
    },
    confirm: () => h.ctrl.confirm(h.studio, h.onCommit, R2_NOW),
  };
  return h;
}

describe("M2-S7 R1#2 · listing-source staging and confirmation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("1 · selecting a file only stages it (safe summary) and writes nothing", async () => {
    const h = r2Harness();
    const before = h.studio;
    await h.ctrl.select(r2File("source.json", r2Source(1)));
    expect(h.ctrl.view().staged).toMatchObject({ name: "source.json", revision: 1, entries: 1 });
    expect(h.ctrl.view().errorCode).toBeNull();
    expect(h.writes).toBe(0);
    expect(h.studio).toBe(before);
    expect(h.studio.listingSource ?? null).toBeNull();
  });

  it("2 · Cancel clears the staged file and writes nothing; a later confirm is a no-op", async () => {
    const h = r2Harness();
    await h.ctrl.select(r2File("source.json", r2Source(1)));
    h.ctrl.cancel();
    expect(h.ctrl.view()).toEqual({ staged: null, errorCode: null });
    expect(h.confirm()).toBeNull();
    expect(h.writes).toBe(0);
  });

  it("3 · a rejected read or undecodable file writes nothing and maps to safe copy", async () => {
    const h = r2Harness();
    const failing = { name: "x.json", arrayBuffer: () => Promise.reject(new Error("EACCES C:/secret/path")) };
    await expect(h.ctrl.select(failing)).resolves.toBeUndefined();
    expect(h.ctrl.view()).toEqual({ staged: null, errorCode: "READ_FAILED" });
    const copy = siteCommandErrorCopy("READ_FAILED", { listingSource: true, managerOnly: true });
    expect(copy).toBe(LISTING_SOURCE_READ_FAILED_COPY);
    expect(copy).not.toContain("EACCES");
    await h.ctrl.select({ name: "bad.json", arrayBuffer: () => Promise.resolve(new Uint8Array([0xff, 0xfe]).buffer as ArrayBuffer) });
    expect(h.ctrl.view()).toEqual({ staged: null, errorCode: "VALIDATION_FAILED" });
    expect(h.confirm()).toBeNull();
    expect(h.writes).toBe(0);
  });

  it("4 · a delayed older read (after a newer pick, Cancel or unmount) is discarded", async () => {
    const h = r2Harness();
    const older = r2Deferred("older.json");
    const olderDone = h.ctrl.select(older.file);
    await h.ctrl.select(r2File("newer.json", r2Source(1)));
    older.resolve(r2Source(7, true));
    await olderDone;
    expect(h.ctrl.view().staged).toMatchObject({ name: "newer.json", revision: 1 });

    const olderFailing = r2Deferred("older-fail.json");
    const failDone = h.ctrl.select(olderFailing.file);
    await h.ctrl.select(r2File("newer.json", r2Source(1)));
    olderFailing.reject(new Error("late"));
    await failDone;
    expect(h.ctrl.view()).toMatchObject({ errorCode: null, staged: { name: "newer.json" } });

    const afterCancel = r2Deferred("after-cancel.json");
    const cancelDone = h.ctrl.select(afterCancel.file);
    h.ctrl.cancel();
    afterCancel.resolve(r2Source(1));
    await cancelDone;
    expect(h.ctrl.view().staged).toBeNull();

    const afterUnmount = r2Deferred("after-unmount.json");
    const unmountDone = h.ctrl.select(afterUnmount.file);
    const published = h.views.length;
    h.ctrl.unmount();
    afterUnmount.resolve(r2Source(1));
    await unmountDone;
    expect(h.views.length).toBe(published);
    expect(h.ctrl.view().staged).toBeNull();
    expect(h.confirm()).toBeNull();
    expect(h.writes).toBe(0);
  });

  it("5 · a rename committed between selection and confirmation survives", async () => {
    const h = r2Harness();
    await h.ctrl.select(r2File("source.json", r2Source(1)));
    expect(h.onCommit(s2Expect(renameLocalSite(h.studio, "site-east", { name: "东区旗舰", slug: "east-store" }, R2_NOW)).state)).toBe(true);
    expect(h.confirm()).toEqual({ ok: true, name: "source.json" });
    const east = buildSiteDirectoryRows(h.studio, R2_NOW).find((r) => r.id === "site-east");
    expect(east).toMatchObject({ slug: "east-store", name: "东区旗舰" });
    expect(h.studio.listingSource?.revision).toBe(1);
    expect(h.writes).toBe(2);
  });

  it("6 · confirmation rejects a stale revision and applies the current valid one once", async () => {
    const h = r2Harness();
    await h.ctrl.select(r2File("stale.json", r2Source(1)));
    // Another replacement lands revision 1 with different contents first.
    expect(h.onCommit(s2Expect(replaceLocalListingSource(h.studio, r2Source(1, true), R2_NOW)).state)).toBe(true);
    const committed = h.studio;
    expect(h.confirm()).toEqual({ ok: false, code: "VERSION_CONFLICT" });
    expect(h.studio).toBe(committed);
    expect(h.writes).toBe(1);
    expect(h.ctrl.view()).toEqual({ staged: null, errorCode: "VERSION_CONFLICT" });

    await h.ctrl.select(r2File("next.json", r2Source(2)));
    h.refuse = true;
    expect(h.confirm()).toEqual({ ok: false, code: null });
    expect(h.studio).toBe(committed);
    expect(h.ctrl.view().staged).toMatchObject({ name: "next.json", revision: 2 });
    h.refuse = false;
    expect(h.confirm()).toEqual({ ok: true, name: "next.json" });
    expect(h.writes).toBe(2);
    expect(h.studio.listingSource?.revision).toBe(2);
    expect(h.confirm()).toBeNull();
    expect(h.writes).toBe(2);
  });

  it("the confirmation dialog shows only filename, revision and entry count", () => {
    vi.stubGlobal("document", { body: {} });
    const html = renderToStaticMarkup(
      createElement(ListingSourceConfirmDialog, {
        staged: { name: "source.json", value: { secret: "RAW-CONTENT-9F" }, revision: 3, entries: 2 },
        onConfirm: m2Noop,
        onCancel: m2Noop,
      }),
    );
    const copy = LISTING_SOURCE_CONFIRM_COPY;
    expect(html).toContain('data-testid="listing-source-confirm"');
    expect(html).toContain('role="dialog"');
    for (const line of [copy.fileName("source.json"), copy.revision(3), copy.entries(2)]) expect(html).toContain(line);
    expect(m2Button(html, copy.confirm)).toBe(true);
    expect(m2Button(html, copy.cancel)).toBe(true);
    expect(html).not.toContain("RAW-CONTENT-9F");
  });

  it("SiteWorkspace stages on file selection and replaces only from the confirmation dialog", async () => {
    const NODE_FS = "node:fs";
    const fs = (await import(/* @vite-ignore */ NODE_FS)) as {
      readFileSync(path: URL, encoding: "utf8"): string;
    };
    const features = fs.readFileSync(new URL("../features.tsx", import.meta.url), "utf8");
    const workspace = /export function SiteWorkspace\([\s\S]*?\n}\r?\n/.exec(features)?.[0] ?? "";
    expect(workspace).not.toBe("");
    const onSourceFile = /const onSourceFile = [\s\S]*?\n {2}};/.exec(workspace)?.[0] ?? "";
    expect(onSourceFile).toMatch(/listingImport\.select\(file\)/);
    expect(onSourceFile).not.toMatch(/replaceLocalListingSource|onCommit|run\(/);
    expect(features).not.toMatch(/m2Store\.replaceLocalListingSource\(/);
    expect(workspace).toMatch(/listingImport\.confirm\(state, \(next\) => \{\s+if \(!onCommit\(next\)\) return false;/);
    expect(workspace).toMatch(/next\.listingSource !== state\.listingSource\) \{\s+sourceDetails\.set\(next\.listingSource, \{ scope: null, by: "本地用户", at \}\)/);
    expect(workspace).toMatch(/<ListingSourceConfirmDialog\b[\s\S]*?onConfirm=\{confirmSource\}[\s\S]*?onCancel=\{\(\) => listingImport\.cancel\(\)\}/);
    expect(workspace).toMatch(/listingImport\.unmount\(\)/);
  });
});

import {
  SITE_EDIT_CLEAN,
  addReadyProductsToSite,
  saveSiteEdits,
  siteBuilderInitialSelection,
  siteBuilderSource,
  siteEditDirty,
  siteSwitchDecision as r4SwitchDecision,
  unassignedReadyProductIds,
} from "../SiteDirectoryPanel";
import { createLocalSite as r4CreateLocalSite, updateSiteDraft as r4UpdateSiteDraft } from "./store";

const R4_NOW = "2026-12-12T00:00:00.000Z";
type R4Draft = S2State["site"];
const r4Base = (): S2State => {
  const base = createSeed();
  return {
    ...base,
    products: base.products.map((p, i) => (i < 3 ? { ...p, status: "ready" as const } : p)),
  };
};
const r4WithB = (): S2State => {
  const base = r4Base();
  const created = r4CreateLocalSite(
    base,
    {
      id: "site-b",
      slug: "b-store",
      name: "B 店",
      draft: { ...structuredClone(base.site), productIds: [], generated: false },
    },
    R4_NOW,
  );
  if (!created.ok) throw new Error(created.code);
  return created.state;
};
const r4Committer = (accept: boolean) => {
  const writes: S2State[] = [];
  return {
    writes,
    onCommit: (next: S2State) => {
      if (accept) writes.push(next);
      return accept;
    },
  };
};
const r4BuildDefault = (state: S2State, draft: R4Draft) =>
  r4UpdateSiteDraft(state, S2_DEFAULT_ID, { ...draft, generated: true }, R4_NOW);
const r4Source = async (rel: string) => {
  const NODE_FS = "node:fs";
  const fs = (await import(/* @vite-ignore */ NODE_FS)) as {
    readFileSync(path: URL, encoding: "utf8"): string;
  };
  return fs.readFileSync(new URL(rel, import.meta.url), "utf8").replace(/\r\n/g, "\n");
};

describe("M2-S7 R1#4 · shared active site and dirty draft (Builder + SiteWorkspace)", () => {
  it("Builder reads the active site: legacy state.site for the default, a new sibling starts empty", () => {
    const s = r4WithB();
    expect(siteBuilderSource(s, S2_DEFAULT_ID)).toBe(s.site);
    expect(siteBuilderSource(s, "site-b")).toEqual(findSite(s, "site-b")?.draft);
    expect(siteBuilderInitialSelection(s, "site-b")).toEqual([]);
    const ready = s.products.filter((p) => p.status === "ready").map((p) => p.id);
    expect(ready.length).toBeGreaterThan(0);
    if (!s.site.generated) expect(siteBuilderInitialSelection(s, S2_DEFAULT_ID)).toEqual(ready);
  });

  it("editing A's heading with no reorder is dirty, so switching to B prompts", () => {
    const s = r4WithB();
    const edited = { builder: { ...s.site, headline: `${s.site.headline}·A` }, order: null };
    expect(siteEditDirty(SITE_EDIT_CLEAN)).toBe(false);
    expect(r4SwitchDecision(S2_DEFAULT_ID, "site-b", siteEditDirty(SITE_EDIT_CLEAN))).toBe("switch");
    expect(siteEditDirty(edited)).toBe(true);
    expect(r4SwitchDecision(S2_DEFAULT_ID, "site-b", siteEditDirty(edited))).toBe("prompt");
  });

  it("Save persists A before switching: default via the legacy path, a sibling into its own draft", () => {
    const s = r4WithB();
    const headline = `${s.site.headline}·A`;
    const a = r4Committer(true);
    expect(
      saveSiteEdits(s, S2_DEFAULT_ID, { builder: { ...s.site, headline }, order: null }, a.onCommit, R4_NOW, r4BuildDefault),
    ).toEqual({ ok: true });
    expect(a.writes).toHaveLength(1);
    expect(a.writes[0].site.headline).toBe(headline);
    expect(findSite(a.writes[0], "site-b")?.draft).toEqual(findSite(s, "site-b")?.draft);

    const bDraft = findSite(s, "site-b")?.draft;
    if (!bDraft) throw new Error("missing site-b");
    const b = r4Committer(true);
    const noDefault = () => {
      throw new Error("the default-site path must not run for a sibling");
    };
    expect(
      saveSiteEdits(s, "site-b", { builder: { ...bDraft, headline: "B 标题" }, order: null }, b.onCommit, R4_NOW, noDefault),
    ).toEqual({ ok: true });
    expect(findSite(b.writes[0], "site-b")?.draft.headline).toBe("B 标题");
    expect(findSite(b.writes[0], "site-b")?.draft.generated).toBe(true);
    expect(b.writes[0].site).toEqual(s.site);
  });

  it("a refused storage write keeps A's pending edits and reports no switch", () => {
    const s = r4WithB();
    const session = { builder: { ...s.site, headline: `${s.site.headline}·A` }, order: null };
    const refused = r4Committer(false);
    expect(saveSiteEdits(s, S2_DEFAULT_ID, session, refused.onCommit, R4_NOW, r4BuildDefault)).toEqual({
      ok: false,
      errorCode: null,
    });
    expect(refused.writes).toHaveLength(0);
    expect(siteEditDirty(session)).toBe(true);
  });

  it("adding a ready product to newly created B updates B and leaves A unchanged", () => {
    const s = r4WithB();
    const candidates = unassignedReadyProductIds(s, "site-b");
    expect(candidates.length).toBeGreaterThan(0);
    const added = addReadyProductsToSite(s, "site-b", [candidates[0]], R4_NOW);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(findSite(added.state, "site-b")?.draft.productIds).toEqual([candidates[0]]);
    expect(added.state.site).toEqual(s.site);
    expect(unassignedReadyProductIds(added.state, "site-b")).not.toContain(candidates[0]);
    expect(addReadyProductsToSite(s, "site-b", ["no-such-product"], R4_NOW).ok).toBe(false);
  });

  it("App holds the session above the site view; directory switch and Overview jump share one guard", async () => {
    const app = await r4Source("../App.tsx");
    const features = await r4Source("../features.tsx");
    expect(app).toMatch(/const \[siteActiveId, setSiteActiveId\] = useState/);
    expect(app).toMatch(/const \[sitePendingOrder, setSitePendingOrder\] = useState/);
    expect(app).toMatch(/const \[builderPending, setBuilderPending\] = useState/);
    expect(app).toMatch(
      /<Builder\s+key=\{`\$\{siteActiveId\}:\$\{builderEpoch\}`\}[\s\S]*?siteId=\{siteActiveId\}[\s\S]*?initialPending=\{builderPending\}[\s\S]*?onPendingChange=\{setBuilderPending\}[\s\S]*?onSave=\{onSaveActiveSite\}/,
    );
    expect(app.indexOf("<Builder")).toBeLessThan(app.indexOf("<SiteWorkspace"));
    expect(app).toMatch(
      /<SiteWorkspace[\s\S]*?activeSiteId=\{siteActiveId\}[\s\S]*?pendingOrder=\{sitePendingOrder\}[\s\S]*?builderPending=\{builderPending\}[\s\S]*?onDiscardBuilder=\{discardBuilderEdits\}/,
    );
    const openSite = /onOpenSite=\{\(id, opener\) => \{[\s\S]*?\}\}/.exec(app)?.[0] ?? "";
    expect(openSite).toMatch(/setSiteFocus\(\{ id, nonce: Date\.now\(\), opener \}\)/);
    expect(openSite).toMatch(/setSiteFocus\(/);
    expect(openSite).not.toMatch(/setBuilderPending|setSitePendingOrder|setSiteActiveId/);

    const builder = /export function Builder\([\s\S]*?\n}\n/.exec(features)?.[0] ?? "";
    expect(builder).toMatch(/useState<SiteDraft>\(\(\) => initialPending \?\? source\)/);
    expect(builder).not.toMatch(/useState\(state\.site\)/);
    expect(builder).toMatch(/onPendingChange\?\.\(/);
    const workspace = /export function SiteWorkspace\([\s\S]*?\n}\n/.exec(features)?.[0] ?? "";
    expect(workspace).toMatch(/const dirty = siteEditDirty\(\{ builder: builderPending, order: pendingOrder \}\)/);
    expect(workspace).toMatch(/requestSwitch\(\s*focus\.id,/);
    expect(workspace).toMatch(/onCancel=\{\(\) => resolvePrompt\("cancel"\)\}/);
    const switchTo = /const switchTo = [\s\S]*?\n {2}};/.exec(workspace)?.[0] ?? "";
    expect(switchTo).toMatch(/setPendingOrder\(null\)[\s\S]*onDiscardBuilder\(\)[\s\S]*onActiveSiteChange\(siteId\)/);
    expect(workspace).toMatch(/saveSiteEdits\(/);
    expect(workspace).not.toMatch(/onAdd=\{onAddProducts\}/);
    expect(workspace).toMatch(/addReadyProductsToSite\(state, activeSite\.id/);
  });
});

import { Builder, SiteOverviewSummary, resolveTaskJumpTarget, applyServerListingSource } from "../features";
import {
  SITE_DEFAULT_ONLY_NOTE,
  SITE_EDIT_CLEAN as R5_CLEAN,
  SITE_SWITCH_FROM_DIRECTORY,
  addReadyProductsToSession,
  focusSiteOverviewOpener,
  resolveSiteSwitch,
  siteEditDirty as r5Dirty,
  type SiteEditSession,
  type SiteSwitchOrigin,
} from "../SiteDirectoryPanel";

const R5_HEADING = "B 未保存标题";
const r5Opener = (attr: string) => ({
  focus: vi.fn(),
  getAttribute: (name: string) => (name === "data-site-overview-opener" ? attr : null),
});
const r5Doc = (els: Array<ReturnType<typeof r5Opener>>) =>
  ({ querySelectorAll: () => els }) as unknown as Pick<Document, "querySelectorAll">;
const r5Builder = (state: S2State, siteId: string, initialPending: R4Draft | null = null) =>
  renderToStaticMarkup(
    createElement(Builder, {
      state,
      siteId,
      initialPending,
      onSave: () => true,
      onRelease: vi.fn(),
      onRestoreRelease: vi.fn(),
      onRevertBackup: vi.fn(),
    }),
  );

describe("M2-S7 R1 r3 #4.1/#4.3 · Add keeps B's pending heading; cancel returns to its origin", () => {
  const origins: SiteSwitchOrigin[] = [
    SITE_SWITCH_FROM_DIRECTORY,
    { kind: "overview", opener: "linked:task-linked-a" },
  ];

  it.each(origins)("B dirty → Add ready product → switch to A ($kind): Escape keeps B, Discard clears B only, Save persists both", (origin) => {
    const s = r4WithB();
    const bDraft = findSite(s, "site-b")?.draft;
    if (!bDraft) throw new Error("missing site-b");
    const dirty: SiteEditSession = { builder: { ...bDraft, headline: R5_HEADING }, order: null };
    const product = unassignedReadyProductIds(s, "site-b", dirty.builder?.productIds)[0];
    expect(product).toBeTruthy();

    // Add joins the pending session: no write, the heading survives, B stays dirty.
    const added = addReadyProductsToSession(s, "site-b", dirty, [product]);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const pending = added.session;
    expect(pending.builder?.headline).toBe(R5_HEADING);
    expect(pending.builder?.productIds).toEqual([product]);
    expect(r5Dirty(pending)).toBe(true);
    expect(unassignedReadyProductIds(s, "site-b", pending.builder?.productIds)).not.toContain(product);
    expect(addReadyProductsToSession(s, "site-b", pending, [product]).ok).toBe(false);
    // Builder remounted from the merged session still shows the unsaved heading.
    expect(r5Builder(s, "site-b", pending.builder)).toContain(R5_HEADING);

    // The switch (directory row or Overview linkedSiteId jump) prompts.
    expect(siteSwitchDecision("site-b", S2_DEFAULT_ID, r5Dirty(pending))).toBe("prompt");
    const prompt = { target: S2_DEFAULT_ID, origin };
    const ctx = (onCommit: (next: S2State) => boolean) => ({
      state: s,
      activeSiteId: "site-b",
      session: pending,
      prompt,
      onCommit,
      now: R4_NOW,
      buildDefault: r4BuildDefault,
    });

    // Escape → onCancel → B stays active with its heading and added product.
    const onCancel = vi.fn();
    const esc = { key: "Escape", shiftKey: false, preventDefault: vi.fn(), stopPropagation: vi.fn() };
    handleSiteDialogKeyDown(esc, null, onCancel);
    expect(onCancel).toHaveBeenCalledTimes(1);
    const none = r4Committer(true);
    const kept = resolveSiteSwitch("cancel", ctx(none.onCommit));
    expect(kept).toEqual({
      ok: true,
      activeSiteId: "site-b",
      session: pending,
      returnToOverview: origin.kind === "overview" ? origin.opener : null,
    });
    expect(none.writes).toHaveLength(0);

    if (origin.kind === "directory") {
      // Directory cancel stays local: the dialog's cleanup refocuses the still-mounted row opener.
      const rowOpener = { focus: vi.fn() };
      const doc = {
        activeElement: rowOpener,
        querySelector: () => null,
        body: { style: { overflow: "" } },
      } as unknown as Parameters<typeof enterModalFocus>[0];
      const leave = enterModalFocus(doc, { focus: vi.fn() } as unknown as HTMLElement);
      leave();
      expect(rowOpener.focus).toHaveBeenCalledTimes(1);
    } else {
      // Overview cancel: App returns to Overview and focuses the remounted opener, not a stale one.
      const stale = r5Opener(origin.opener);
      const other = r5Opener("readiness:site-b");
      const remounted = r5Opener(origin.opener);
      expect(focusSiteOverviewOpener(r5Doc([other, remounted]), kept.ok ? kept.returnToOverview ?? "" : "")).toBe(true);
      expect(remounted.focus).toHaveBeenCalledTimes(1);
      expect(other.focus).not.toHaveBeenCalled();
      expect(stale.focus).not.toHaveBeenCalled();
    }

    // Discard: switch to A, B's edits dropped, nothing written, A untouched.
    expect(resolveSiteSwitch("discard", ctx(none.onCommit))).toEqual({
      ok: true,
      activeSiteId: S2_DEFAULT_ID,
      session: R5_CLEAN,
      returnToOverview: null,
    });
    expect(none.writes).toHaveLength(0);
    expect(findSite(s, "site-b")?.draft).toEqual(bDraft);

    // Save: one write carries both the heading and the added product; A unchanged.
    const saver = r4Committer(true);
    expect(resolveSiteSwitch("save", ctx(saver.onCommit))).toEqual({
      ok: true,
      activeSiteId: S2_DEFAULT_ID,
      session: R5_CLEAN,
      returnToOverview: null,
    });
    expect(saver.writes).toHaveLength(1);
    const savedB = findSite(saver.writes[0], "site-b")?.draft;
    expect(savedB?.headline).toBe(R5_HEADING);
    expect(savedB?.productIds).toEqual([product]);
    expect(saver.writes[0].site).toEqual(s.site);

    // A refused save keeps B active (no switch, edits retained by the caller).
    expect(resolveSiteSwitch("save", ctx(r4Committer(false).onCommit))).toEqual({ ok: false, errorCode: null });
  });

  it("R1 r4: reorder → deselect → re-add under a pending order keeps each product once through Save and reload", () => {
    const withB = r4WithB();
    const stored = findSite(withB, "site-b")?.draft;
    if (!stored) throw new Error("missing site-b");
    const s = r4UpdateSiteDraft(withB, "site-b", { ...stored, productIds: ["p-tote", "p-ceramic"] }, R4_NOW);
    const bDraft = findSite(s, "site-b")?.draft;
    if (!bDraft) throw new Error("missing site-b");
    expect(bDraft.productIds).toEqual(["p-tote", "p-ceramic"]);

    // Reorder (non-null pending order), then edit B's heading and deselect p-ceramic in Builder.
    const pending: SiteEditSession = {
      builder: { ...bDraft, headline: R5_HEADING, productIds: ["p-tote"] },
      order: ["p-ceramic", "p-tote"],
    };
    expect(unassignedReadyProductIds(s, "site-b", pending.builder?.productIds)).toContain("p-ceramic");

    // Re-add p-ceramic via Add: the pending order keeps it once, the heading survives.
    const readded = addReadyProductsToSession(s, "site-b", pending, ["p-ceramic"]);
    expect(readded.ok).toBe(true);
    if (!readded.ok) return;
    const session = readded.session;
    expect(session.builder?.headline).toBe(R5_HEADING);
    expect(session.builder?.productIds).toEqual(["p-tote", "p-ceramic"]);
    expect(session.order).toEqual(["p-ceramic", "p-tote"]);
    const rows = buildAssortmentItems(s, "site-b", session.order ?? undefined).map((i) => i.productId);
    expect(rows).toEqual(["p-ceramic", "p-tote"]);
    expect(new Set(rows).size).toBe(rows.length);

    // Control: a genuinely new ready product is appended once at the end of the pending order.
    const withShirt = addReadyProductsToSession(s, "site-b", session, ["p-shirt", "p-shirt"]);
    expect(withShirt.ok && withShirt.session.order).toEqual(["p-ceramic", "p-tote", "p-shirt"]);

    // Switch Save: one write, B unique with its heading, A unchanged.
    const saver = r4Committer(true);
    expect(
      resolveSiteSwitch("save", {
        state: s,
        activeSiteId: "site-b",
        session,
        prompt: { target: S2_DEFAULT_ID, origin: SITE_SWITCH_FROM_DIRECTORY },
        onCommit: saver.onCommit,
        now: R4_NOW,
        buildDefault: r4BuildDefault,
      }),
    ).toEqual({ ok: true, activeSiteId: S2_DEFAULT_ID, session: R5_CLEAN, returnToOverview: null });
    expect(saver.writes).toHaveLength(1);
    const saved = saver.writes[0];
    const savedB = findSite(saved, "site-b")?.draft;
    expect(savedB?.headline).toBe(R5_HEADING);
    expect(savedB?.productIds).toEqual(["p-ceramic", "p-tote"]);
    expect(saved.site).toEqual(s.site);

    // saveState/loadState reload keeps B unique and A unchanged.
    vi.stubGlobal("window", { localStorage: r3MemoryStorage() });
    try {
      saveState(saved, R4_NOW);
      const loaded = loadState();
      const loadedB = findSite(loaded, "site-b")?.draft;
      expect(loadedB?.productIds).toEqual(["p-ceramic", "p-tote"]);
      expect(loadedB?.headline).toBe(R5_HEADING);
      expect(loaded.site.productIds).toEqual(s.site.productIds);
      expect(loaded.site.headline).toBe(s.site.headline);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("Overview renders a stable opener identity on every open-site control", () => {
    const s = r4WithB();
    const html = renderToStaticMarkup(createElement(SiteOverviewSummary, { state: s, onOpenSite: vi.fn() }));
    const totals = siteOverviewTotals(s, new Date().toISOString());
    for (const row of totals.readiness) expect(html).toContain(`data-site-overview-opener="readiness:${row.siteId}"`);
    for (const task of totals.linked) expect(html).toContain(`data-site-overview-opener="linked:${task.taskId}"`);
    expect(focusSiteOverviewOpener(r5Doc([]), "readiness:site-b")).toBe(false);
  });
});

import {
  createSiteRelease as f2CreateRelease,
  releasesForSite as f2ReleasesFor,
  restoreBackupForSite as f2BackupFor,
  restoreSiteRelease as f2RestoreRelease,
  revertSiteRestoreBackup as f2RevertBackup,
} from "./releaseHistory";
import { buildStaticSite as f2Build, siteExportFilename as f2Filename } from "./staticExport";

describe("M2-S8b F2 · per-site export, snapshots, history, restore and backup", () => {
  const r5TwoSites = (): S2State => {
    const base = r4WithB();
    const ready = base.products.filter((p) => p.status === "ready").map((p) => p.id);
    const bDraft = findSite(base, "site-b")?.draft;
    if (!bDraft) throw new Error("missing site-b");
    const withB = r4UpdateSiteDraft(
      base,
      "site-b",
      { ...bDraft, headline: "B 专属标题", productIds: [ready[1]], generated: true },
      R4_NOW,
    );
    return { ...withB, site: { ...withB.site, headline: "A 专属标题", productIds: [ready[0]], generated: true } };
  };
  const indexOf = (result: ReturnType<typeof f2Build>) =>
    result.files.find((f) => f.path === "index.html")?.content ?? "";

  it("B's Builder shows B with its own export, snapshot and history; A keeps them", () => {
    const s = r5TwoSites();
    const a = r5Builder(s, S2_DEFAULT_ID);
    const b = r5Builder(s, "site-b");
    expect(a).toContain("A 专属标题");
    expect(a).toContain('data-testid="export-static-site"');
    expect(a).toContain('data-testid="release-history-panel"');
    expect(a).toContain("发布前检查");
    expect(a).not.toContain(SITE_DEFAULT_ONLY_NOTE);
    expect(b).toContain("B 专属标题");
    expect(b).not.toContain("A 专属标题");
    expect(b).toContain('data-testid="export-static-site"');
    expect(b).toContain('data-testid="release-history-panel"');
    expect(b).toContain("发布前检查");
    expect(b).not.toContain('data-testid="builder-default-only-note"');
    expect(b).not.toContain(SITE_DEFAULT_ONLY_NOTE);
  });

  it("buildStaticSite(siteId) exports the sibling's draft and versions it per site", () => {
    const s = r5TwoSites();
    const bSite = findSite(s, "site-b");
    if (!bSite) throw new Error("missing site-b");
    const b = f2Build(s, "", undefined, "site-b");
    expect(indexOf(b)).toContain("B 专属标题");
    expect(indexOf(b)).not.toContain("A 专属标题");
    expect(b.brand).toBe(bSite.draft.brand);
    expect(b.template).toBe(bSite.draft.template);
    expect(b.productCount).toBe(1);
    expect(b.isDraft).toBe(true);
    expect(f2Filename(bSite.slug, b)).toBe(`${bSite.slug}-draft.zip`);
    // Omitted siteId keeps the legacy site-default export.
    expect(indexOf(f2Build(s, ""))).toContain("A 专属标题");

    const snap = f2CreateRelease(s, "site-b");
    expect(snap.outcome.ok).toBe(true);
    const after = f2Build(snap.state, "", undefined, "site-b");
    expect(after.isDraft).toBe(false);
    expect(after.version).toBe(1);
    expect(f2Filename(bSite.slug, after)).toBe(`${bSite.slug}-v1.zip`);
    // B's snapshot never makes A's draft export look released.
    expect(f2Build(snap.state, "").isDraft).toBe(true);
  });

  it("sibling snapshot, restore and backup revert leave site-default and master products untouched", () => {
    const s = r5TwoSites();
    const created = f2CreateRelease(s, "site-b");
    expect(created.outcome.ok).toBe(true);
    const bReleases = f2ReleasesFor(created.state, "site-b");
    expect(bReleases).toHaveLength(1);
    expect(f2ReleasesFor(created.state, S2_DEFAULT_ID).some((r) => r.siteId === "site-b")).toBe(false);
    const bDraft = findSite(created.state, "site-b")?.draft;
    if (!bDraft) throw new Error("missing site-b");
    const edited = r4UpdateSiteDraft(created.state, "site-b", { ...bDraft, headline: "B 改后标题" }, R4_NOW);
    const aSite = JSON.stringify(edited.site);
    const master = JSON.stringify(edited.products);
    const aBackup = edited.restoreBackup;

    const restored = f2RestoreRelease(edited, "site-b", bReleases[0].id);
    expect(restored.outcome.ok).toBe(true);
    const st = restored.state;
    expect(findSite(st, "site-b")?.draft.headline).toBe("B 专属标题");
    expect(f2BackupFor(st, "site-b")?.site.headline).toBe("B 改后标题");
    expect(st.restoreBackup).toEqual(aBackup);
    expect(JSON.stringify(st.site)).toBe(aSite);
    expect(JSON.stringify(st.products)).toBe(master);
    expect(f2ReleasesFor(st, "site-b")).toHaveLength(2);
    expect(f2ReleasesFor(st, S2_DEFAULT_ID)).toEqual(f2ReleasesFor(edited, S2_DEFAULT_ID));

    const reverted = f2RevertBackup(st, "site-b");
    expect(findSite(reverted, "site-b")?.draft.headline).toBe("B 改后标题");
    expect(f2BackupFor(reverted, "site-b")).toBeUndefined();
    expect(JSON.stringify(reverted.site)).toBe(aSite);
    expect(JSON.stringify(reverted.products)).toBe(master);
    expect(reverted.releases).toEqual(st.releases);
    // Nothing left to revert: the state comes back as is.
    expect(f2RevertBackup(reverted, "site-b")).toBe(reverted);
  });

  it("App wires the active site's snapshot, restore and revert without the default-only guard", async () => {
    const app = await r4Source("../App.tsx");
    expect(app).not.toMatch(/guardDefaultSiteAction/);
    expect(app).toMatch(/onRelease=\{onReleaseActiveSite\}/);
    expect(app).toMatch(/onRestoreRelease=\{onRestoreActiveSiteRelease\}/);
    expect(app).toMatch(/onRevertBackup=\{onRevertActiveSiteRestore\}/);
    // M2-S8b Slice 2d: cloud calls build on studioRef.current and carry the server release.
    expect(app).toMatch(/const base = serverRelease \? studioRef\.current : studio;/);
    expect(app).toMatch(/createSiteRelease\(base, siteActiveId, serverRelease\)/);
    expect(app).toMatch(/restoreSiteRelease\(base, siteActiveId, releaseId, serverRelease, targetVersion\)/);
    expect(app).toMatch(/revertSiteRestoreBackup\(studio, siteActiveId\)/);
  });
});

describe("M2-S10a merchant source and linked tasks", () => {
  it("uses the canonical replacement copy and clears a previous source on a null GET", () => {
    expect(SITE_WORKSPACE_COPY.replaceSource).toBe("上传并替换数据源");
    expect(LISTING_SOURCE_CONFIRM_COPY).toMatchObject({
      title: "确认替换商户收录数据源",
      body: "仅读取所选 UTF-8 JSON 文件内容并整份替换当前快照，不访问本地路径、外部链接或后台文件。",
      confirm: "上传并替换数据源", cancel: "取消",
    });
    expect(SITE_WORKSPACE_COPY.sourceProvenance(3, "甲", "UTC")).toBe("数据源版本 v3 · 更新人 甲 · 更新时间（UTC）UTC");
    const state = s2Expect(replaceLocalListingSource(s2WithSite(), r2Source(1, false), R2_NOW)).state;
    expect(state.listingSource?.revision).toBe(1);
    expect(applyServerListingSource(state, { source: null }).listingSource).toBeUndefined();
  });

  it.each(["readiness", "listing"])("resolves %s site keys with explicit links taking priority", (kind) => {
    const state = s2WithSite();
    const task = { ...state.tasks[0], linkedSiteId: undefined, dedupeKey: kind + ":site:site-east" };
    const jump = resolveTaskJumpTarget(task, state);
    expect(jump).toEqual({ label: "前往关联站点", view: "site", siteId: "site-east" });
    expect(resolveTaskJumpTarget(task, state, () => false)).toBeNull();
    expect(resolveTaskJumpTarget({ ...task, linkedSiteId: "site-default" }, state)?.siteId).toBe("site-default");
  });
});
