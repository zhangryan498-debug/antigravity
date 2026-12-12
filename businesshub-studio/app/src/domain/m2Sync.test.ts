import { describe, expect, it } from "vitest";
import {
  INITIAL_LISTING,
  LISTING_TICK_MS,
  delistListing,
  listingBlockers,
  listingTickDue,
  planListingTask,
  reconcileListing,
  relistListing,
  replaceListingSource,
  selectManifestEntries,
  vetoedSiteIds,
  type ListingBlocker,
  type ListingFields,
  type ListingSource,
} from "./siteReconciler";
import {
  DEFAULT_SITE_ID,
  SITE_LIMIT,
  checkSiteCapacity,
  countNonArchivedSites,
  effectiveProductIds,
  listActiveSites,
  listSites,
  productFlagFor,
  pruneProductFlags,
  siteLifecycleStatus,
  stateSchema,
  type SiteLocalMetadata,
  type StudioState,
} from "./model";
import { serializeSitesIndex } from "./staticExport";

const NOW = "2026-12-12T10:00:00.000Z";
const LATER = "2026-12-12T10:15:00.000Z";
const eligible = { archived: false, generated: true, effectiveReadyProductCount: 1, savedReleaseCount: 1, vetoed: false };

describe("M2-S6b listing blockers (Q6=A order)", () => {
  it("reports every blocker in ARCHIVED → DRAFT → PRODUCT → RELEASE → SOURCE order", () => {
    expect(
      listingBlockers({ archived: true, generated: false, effectiveReadyProductCount: 0, savedReleaseCount: 0, vetoed: true }),
    ).toEqual(["ARCHIVED", "DRAFT_NOT_GENERATED", "NO_READY_PRODUCT", "NO_SAVED_RELEASE", "SOURCE_BLOCKED"]);
    expect(listingBlockers(eligible)).toEqual([]);
  });
});

describe("M2-S6b reconcileListing (OQ-3=B1, OQ-4=B)", () => {
  it("lists an eligible site automatically and keeps listedAt on repeat", () => {
    const first = reconcileListing(undefined, [], NOW);
    expect(first).toEqual({ state: "listed", source: null, automatic: true, reason: null, listedAt: NOW });
    expect(reconcileListing(first, [], LATER)).toEqual(first);
  });

  it("stays unlisted with the first blocker before the first listing", () => {
    expect(reconcileListing(undefined, ["NO_SAVED_RELEASE", "SOURCE_BLOCKED"], NOW)).toEqual({
      state: "unlisted", source: null, automatic: true, reason: "NO_SAVED_RELEASE", listedAt: null,
    });
  });

  it("auto-delists a listed site on a blocker and never re-lists on recovery", () => {
    const listed = reconcileListing(undefined, [], NOW);
    const delisted = reconcileListing(listed, ["SOURCE_BLOCKED"], LATER);
    expect(delisted).toMatchObject({ state: "delisted", source: "auto", automatic: false, reason: "SOURCE_BLOCKED" });
    const recovered = reconcileListing(delisted, [], LATER);
    expect(recovered).toMatchObject({ state: "delisted", source: "auto", reason: "RELIST_REQUIRED", listedAt: null });
    expect(reconcileListing(recovered, [], LATER)).toEqual(recovered);
  });

  it("keeps a manual hold as MANUAL_HOLD whatever the blockers", () => {
    const held = delistListing({ archived: false, siteRevision: 3, expectedRevision: 3 });
    if (!held.ok) throw new Error("delist failed");
    expect(reconcileListing(held.listing, [], LATER).reason).toBe("MANUAL_HOLD");
    expect(reconcileListing(held.listing, ["NO_READY_PRODUCT"], LATER).reason).toBe("MANUAL_HOLD");
  });
});

describe("M2-S6b delist / relist commands (Q7=A)", () => {
  const autoDelisted: ListingFields = { state: "delisted", source: "auto", automatic: false, reason: "RELIST_REQUIRED", listedAt: null };

  it("refuses delist on archived sites and stale revisions", () => {
    expect(delistListing({ archived: true, siteRevision: 1, expectedRevision: 1 })).toMatchObject({ status: 403, code: "PERMISSION_DENIED" });
    expect(delistListing({ archived: false, siteRevision: 2, expectedRevision: 1 })).toMatchObject({ status: 409, code: "VERSION_CONFLICT" });
  });

  it("requires confirm: true and the current revision to re-list", () => {
    expect(relistListing(autoDelisted, [], { archived: false, siteRevision: 4, expectedRevision: 4, confirm: "yes" }, NOW))
      .toMatchObject({ status: 422, code: "VALIDATION_FAILED" });
    expect(relistListing(autoDelisted, [], { archived: false, siteRevision: 4, expectedRevision: 3, confirm: true }, NOW))
      .toMatchObject({ status: 409, code: "VERSION_CONFLICT" });
    expect(relistListing(autoDelisted, [], { archived: false, siteRevision: 4, expectedRevision: 4, confirm: true }, NOW))
      .toEqual({ ok: true, listing: { state: "listed", source: null, automatic: true, reason: null, listedAt: NOW } });
  });

  it("rejects re-list while blocked or already listed", () => {
    const blocked = relistListing(autoDelisted, ["NO_READY_PRODUCT"], { archived: false, siteRevision: 1, expectedRevision: 1, confirm: true }, NOW);
    expect(blocked).toEqual({ ok: false, status: 422, code: "SITE_NOT_ELIGIBLE_FOR_LISTING", blockers: ["NO_READY_PRODUCT"] });
    const listed = reconcileListing(undefined, [], NOW);
    expect(relistListing(listed, [], { archived: false, siteRevision: 1, expectedRevision: 1, confirm: true }, NOW))
      .toMatchObject({ status: 409, code: "SITE_ALREADY_LISTED" });
    expect(relistListing(INITIAL_LISTING, [], { archived: false, siteRevision: 1, expectedRevision: 1, confirm: true }, NOW))
      .toMatchObject({ status: 422, code: "SITE_NOT_ELIGIBLE_FOR_LISTING" });
  });

  it("keeps one listing:site:<siteId> task until a confirmed re-list resolves it", () => {
    const blockers: ListingBlocker[] = ["NO_READY_PRODUCT", "SOURCE_BLOCKED"];
    const delisted = reconcileListing(reconcileListing(undefined, [], NOW), blockers, LATER);
    expect(planListingTask("site-a", delisted, blockers)).toEqual({
      kind: "upsert", dedupeKey: "listing:site:site-a", linkedSiteId: "site-a", description: "NO_READY_PRODUCT, SOURCE_BLOCKED",
    });
    const recovered = reconcileListing(delisted, [], LATER);
    expect(planListingTask("site-a", recovered, [])).toMatchObject({ kind: "upsert", description: "RELIST_REQUIRED" });
    expect(planListingTask("site-a", reconcileListing(undefined, [], NOW), [])).toEqual({ kind: "none" });
    expect(planListingTask("site-a", recovered, [], true)).toEqual({ kind: "resolve", dedupeKey: "listing:site:site-a", linkedSiteId: "site-a" });
  });
});

describe("M2-S6b listing source (OQ-2=B)", () => {
  const known = new Set(["site-default", "site-a"]);
  const v1: ListingSource = { schemaVersion: 1, revision: 1, sites: [{ siteId: "site-a", allowListing: false }] };

  it("accepts a valid sparse file and vetoes only explicit false", () => {
    const result = replaceListingSource(undefined, v1, known);
    expect(result).toEqual({ ok: true, unchanged: false, source: v1 });
    expect([...vetoedSiteIds(v1)]).toEqual(["site-a"]);
    expect(vetoedSiteIds(undefined).size).toBe(0);
  });

  it.each([
    ["extra key", { ...v1, extra: 1 }],
    ["extra entry key", { ...v1, sites: [{ siteId: "site-a", allowListing: true, x: 1 }] }],
    ["duplicate ids", { ...v1, sites: [{ siteId: "site-a", allowListing: true }, { siteId: "site-a", allowListing: false }] }],
    ["zero revision", { ...v1, revision: 0 }],
    ["unsafe revision", { ...v1, revision: 2 ** 53 }],
    ["wrong schemaVersion", { ...v1, schemaVersion: 2 }],
  ])("rolls back an invalid replacement (%s)", (_label, candidate) => {
    expect(replaceListingSource(v1, candidate, known)).toEqual({ ok: false, code: "VALIDATION_FAILED", source: v1 });
  });

  it("rolls back on foreign site IDs and stale revisions", () => {
    expect(replaceListingSource(v1, { ...v1, revision: 2, sites: [{ siteId: "other-tenant", allowListing: false }] }, known))
      .toEqual({ ok: false, code: "SITE_NOT_FOUND", source: v1 });
    expect(replaceListingSource(v1, { ...v1, sites: [] }, known)).toEqual({ ok: false, code: "VERSION_CONFLICT", source: v1 });
  });

  describe("revision parity with server repository.ts:485-496 (Slice 1 remediation 1)", () => {
    const two: ListingSource = {
      schemaVersion: 1,
      revision: 2,
      sites: [
        { siteId: "site-a", allowListing: false },
        { siteId: "site-default", allowListing: true },
      ],
    };

    it("rejects a first revision other than 1", () => {
      expect(replaceListingSource(undefined, { ...v1, revision: 2 }, known)).toEqual({
        ok: false,
        code: "VERSION_CONFLICT",
        source: undefined,
      });
    });

    it("rejects a skipped revision 1 -> 3 and an older revision", () => {
      expect(replaceListingSource(v1, { ...v1, revision: 3 }, known)).toEqual({ ok: false, code: "VERSION_CONFLICT", source: v1 });
      expect(replaceListingSource(two, { ...two, revision: 1 }, known)).toEqual({ ok: false, code: "VERSION_CONFLICT", source: two });
    });

    it("treats the same revision with identical canonical entries as an idempotent retry, even reordered", () => {
      const reordered = { ...two, sites: [...two.sites].reverse() };
      expect(replaceListingSource(two, reordered, known)).toEqual({ ok: true, unchanged: true, source: two });
    });

    it("rejects the same revision with changed entries", () => {
      const changed = { ...two, sites: [{ siteId: "site-a", allowListing: true }, two.sites[1]] };
      expect(replaceListingSource(two, changed, known)).toEqual({ ok: false, code: "VERSION_CONFLICT", source: two });
    });

    it("stores accepted entries canonically sorted by siteId with fixed key order", () => {
      const result = replaceListingSource(v1, { ...two, sites: [{ allowListing: true, siteId: "site-default" }, two.sites[0]] }, known);
      expect(result).toEqual({ ok: true, unchanged: false, source: two });
      if (!result.ok) throw new Error("expected ok");
      expect(JSON.stringify(result.source.sites)).toBe(
        '[{"siteId":"site-a","allowListing":false},{"siteId":"site-default","allowListing":true}]',
      );
    });

    it("an empty sites list at the next revision clears every veto", () => {
      const result = replaceListingSource(v1, { schemaVersion: 1, revision: 2, sites: [] }, known);
      expect(result).toEqual({ ok: true, unchanged: false, source: { schemaVersion: 1, revision: 2, sites: [] } });
      if (!result.ok) throw new Error("expected ok");
      expect(vetoedSiteIds(result.source).size).toBe(0);
    });
  });

  it("a veto before the first release leaves the site unlisted, never delisted", () => {
    const blockers = listingBlockers({ ...eligible, savedReleaseCount: 0, vetoed: vetoedSiteIds(v1).has("site-a") });
    expect(reconcileListing(undefined, blockers, NOW)).toMatchObject({ state: "unlisted", reason: "NO_SAVED_RELEASE" });
  });
});

describe("M2-S6b quarter-hour UTC tick", () => {
  const base = Date.UTC(2026, 11, 12, 10, 0, 0);

  it("runs first, no-ops within the quarter, runs at the next boundary", () => {
    let last: number | undefined;
    let r = listingTickDue(last, base + 60_000);
    expect(r.due).toBe(true); last = r.lastQuarter;
    r = listingTickDue(last, base + LISTING_TICK_MS - 1);
    expect(r.due).toBe(false); expect(r.lastQuarter).toBe(last);
    r = listingTickDue(last, base + LISTING_TICK_MS);
    expect(r.due).toBe(true);
  });

  it("catches up once after many missed intervals", () => {
    const first = listingTickDue(undefined, base);
    const after = listingTickDue(first.lastQuarter, base + 7 * LISTING_TICK_MS + 5);
    expect(after.due).toBe(true);
    expect(listingTickDue(after.lastQuarter, base + 7 * LISTING_TICK_MS + 10).due).toBe(false);
  });
});

describe("M2-S6b sites-index.json manifest bytes (OQ-1=B, Q4=A)", () => {
  it("serializes the empty manifest exactly", () => {
    expect(serializeSitesIndex([])).toBe('{"schemaVersion":1,"sites":[]}\n');
  });

  it("orders keys, sorts slug then siteId by code unit, compact, LF, no BOM", () => {
    const bytes = serializeSitesIndex([
      { releaseVersion: 2, releaseId: "r2", name: "B", slug: "b-shop", siteId: "s2" },
      { siteId: "s9", slug: "a-shop", name: "Ä", releaseId: "r9", releaseVersion: 1 },
      { siteId: "s1", slug: "a-shop", name: "A", releaseId: "r1", releaseVersion: 3, extra: "drop" } as never,
      { siteId: "s3", slug: "B-upper", name: "U", releaseId: "r3", releaseVersion: 1 },
    ]);
    expect(bytes).toBe(
      '{"schemaVersion":1,"sites":[' +
        '{"siteId":"s3","slug":"B-upper","name":"U","releaseId":"r3","releaseVersion":1},' +
        '{"siteId":"s1","slug":"a-shop","name":"A","releaseId":"r1","releaseVersion":3},' +
        '{"siteId":"s9","slug":"a-shop","name":"Ä","releaseId":"r9","releaseVersion":1},' +
        '{"siteId":"s2","slug":"b-shop","name":"B","releaseId":"r2","releaseVersion":2}]}\n',
    );
    expect(bytes.charCodeAt(0)).not.toBe(0xfeff);
    expect(bytes.endsWith("}\n") && !bytes.endsWith("\n\n")).toBe(true);
  });

  it("selects only listed, auto-maintained, unblocked sites with the highest saved release", () => {
    const listed = reconcileListing(undefined, [], NOW);
    const entries = selectManifestEntries([
      { siteId: "s1", slug: "one", name: "One", listing: listed, blockers: [],
        releases: [{ id: "r1", version: 1 }, { id: "r3", version: 3 }, { id: "r2", version: 2 }] },
      { siteId: "s2", slug: "two", name: "Two", listing: reconcileListing(listed, ["SOURCE_BLOCKED"], LATER), blockers: ["SOURCE_BLOCKED"], releases: [{ id: "x", version: 1 }] },
      { siteId: "s3", slug: "three", name: "Three", listing: INITIAL_LISTING, blockers: [], releases: [{ id: "y", version: 1 }] },
      { siteId: "s4", slug: "four", name: "Four", listing: undefined, blockers: [], releases: [{ id: "z", version: 1 }] },
    ]);
    // s1 has no currentReleaseId pointer at all: a saved release is enough.
    expect(entries).toEqual([{ siteId: "s1", slug: "one", name: "One", releaseId: "r3", releaseVersion: 3 }]);
    expect(serializeSitesIndex(entries)).toBe(
      '{"schemaVersion":1,"sites":[{"siteId":"s1","slug":"one","name":"One","releaseId":"r3","releaseVersion":3}]}\n',
    );
  });
});

describe("M2-S6b local site metadata (model.ts: A1 2c, Q2=B, Q3=A, Q5=B, OQ-8=B)", () => {
  const AT = "2026-12-12T00:00:00.000Z";
  const draft = {
    brand: "B", template: "atelier", kicker: "", headline: "H", description: "", cta: "Go",
    generated: true, productIds: ["p1", "p2", "p3"],
  };
  const legacy = { schemaVersion: 1, products: [], site: draft, workflows: [], tasks: [], runs: [], releases: [] };
  const release = (siteId?: string) => ({ id: `r-${siteId ?? "d"}`, version: 1, createdAt: AT, site: draft, products: [], ...(siteId ? { siteId } : {}) });
  const meta = (siteId: string, slug: string, lifecycleStatus: SiteLocalMetadata["lifecycleStatus"]): SiteLocalMetadata => ({
    siteId, name: siteId, slug, lifecycleStatus, siteRevision: 0,
    listing: { state: "unlisted", source: null, automatic: true, reason: null, listedAt: null },
    productFlags: [],
  });
  const parse = (x: unknown) => stateSchema.parse(x) as StudioState;
  const siblings = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `site-${i}`, slug: `s-${i}`, draft }));

  it("a legacy v1 state re-serializes byte for byte (no defaults injected)", () => {
    const text = JSON.stringify({ ...legacy, releases: [release()] });
    expect(JSON.stringify(parse(JSON.parse(text)))).toBe(text);
  });

  it("listingSource, siteMetadata and release productFlags survive a JSON round trip unchanged", () => {
    const state = {
      ...legacy,
      releases: [{ ...release(), productFlags: [{ productId: "p1", publicationState: "excluded", featured: true }] }],
      listingSource: { schemaVersion: 1, revision: 2, sites: [{ siteId: DEFAULT_SITE_ID, allowListing: false }] },
      siteMetadata: [meta(DEFAULT_SITE_ID, "default-site", "archived")],
    };
    const text = JSON.stringify(state);
    expect(JSON.stringify(parse(JSON.parse(text)))).toBe(text);
  });

  it.each([
    ["duplicate siteMetadata siteId", { siteMetadata: [meta("site-a", "aa", "draft"), meta("site-a", "aa", "draft")] }],
    ["unknown metadata key", { siteMetadata: [{ ...meta("site-a", "aa", "draft"), extra: 1 }] }],
    ["duplicate product flag", { siteMetadata: [{ ...meta("site-a", "aa", "draft"), productFlags: [
      { productId: "p1", publicationState: "assigned", featured: false },
      { productId: "p1", publicationState: "excluded", featured: false },
    ] }] }],
    ["bad publicationState", { siteMetadata: [{ ...meta("site-a", "aa", "draft"), productFlags: [{ productId: "p1", publicationState: "hidden", featured: false }] }] }],
    ["listing source revision 0", { listingSource: { schemaVersion: 1, revision: 0, sites: [] } }],
  ])("rejects invalid local metadata (%s)", (_label, extra) => {
    expect(stateSchema.safeParse({ ...legacy, ...extra }).success).toBe(false);
  });

  it("Q5=B: lifecycle is draft before the first saved release, active after, archived when archived", () => {
    expect(siteLifecycleStatus(parse(legacy))).toBe("draft");
    const released = parse({ ...legacy, releases: [release()], sites: [{ id: "site-a", slug: "aa", draft }] });
    expect(siteLifecycleStatus(released)).toBe("active");
    expect(siteLifecycleStatus(released, "site-a")).toBe("draft");
    expect(siteLifecycleStatus(parse({ ...legacy, releases: [release("site-a")], sites: [{ id: "site-a", slug: "aa", draft }] }), "site-a")).toBe("active");
    expect(siteLifecycleStatus(parse({ ...legacy, releases: [release()], siteMetadata: [meta(DEFAULT_SITE_ID, "default-site", "archived")] }))).toBe("archived");
  });

  it("Q3=A: site-default is archived only by its metadata and then leaves the active list", () => {
    expect(listSites(parse(legacy))[0]).toMatchObject({ id: DEFAULT_SITE_ID, archived: false });
    const archived = parse({ ...legacy, siteMetadata: [meta(DEFAULT_SITE_ID, "default-site", "archived")] });
    expect(listSites(archived)[0]).toMatchObject({ id: DEFAULT_SITE_ID, archived: true, draft });
    expect(listActiveSites(archived).map((s) => s.id)).toEqual([]);
  });

  it("Q2=B: counts non-archived sites including site-default and refuses the 51st", () => {
    const full = parse({ ...legacy, sites: siblings(SITE_LIMIT - 1) });
    expect(countNonArchivedSites(full)).toBe(SITE_LIMIT);
    expect(checkSiteCapacity(full)).toEqual({ ok: false, code: "SITE_LIMIT_EXCEEDED", limit: SITE_LIMIT, count: SITE_LIMIT });
    const freed = parse({ ...legacy, sites: siblings(SITE_LIMIT - 1), siteMetadata: [meta(DEFAULT_SITE_ID, "default-site", "archived")] });
    expect(countNonArchivedSites(freed)).toBe(SITE_LIMIT - 1);
    expect(checkSiteCapacity(freed)).toEqual({ ok: true });
    const siblingArchived = parse({ ...legacy, sites: [...siblings(SITE_LIMIT - 1), { id: "site-x", slug: "sx", draft, archived: true }] });
    expect(countNonArchivedSites(siblingArchived)).toBe(SITE_LIMIT);
    expect(checkSiteCapacity(siblingArchived).ok).toBe(false);
  });

  it("OQ-8=B: missing flags read assigned/false; demotion keeps, deselect/delete prune, re-add starts fresh", () => {
    expect(productFlagFor(undefined, "p1")).toEqual({ productId: "p1", publicationState: "assigned", featured: false });
    const flags = [
      { productId: "p1", publicationState: "excluded" as const, featured: true },
      { productId: "p2", publicationState: "published" as const, featured: true },
      { productId: "p3", publicationState: "published" as const, featured: false },
    ];
    expect(effectiveProductIds(["p1", "p2", "p3"], flags)).toEqual(["p2", "p3"]);
    // p1 demoted ready -> review but still in master and selected: kept.
    // p2 deselected, p3 deleted from master: pruned.
    const pruned = pruneProductFlags(flags, ["p1", "p3"], ["p1", "p2"]);
    expect(pruned).toEqual([flags[0]]);
    expect(productFlagFor(pruned, "p2")).toEqual({ productId: "p2", publicationState: "assigned", featured: false });
  });
});