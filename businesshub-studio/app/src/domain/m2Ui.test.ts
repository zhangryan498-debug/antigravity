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
