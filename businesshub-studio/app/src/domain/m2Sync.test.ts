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

describe("M2-S6b Slice 2b: store / backup / releaseHistory wiring", () => {
  const req = <T,>(value: T | undefined | null): T => {
    if (value === undefined || value === null) throw new Error("missing");
    return value;
  };
  const mods = async () => ({
    ...(await import("./store")),
    ...(await import("./backup")),
    ...(await import("./releaseHistory")),
    ...(await import("./seed")),
    ...(await import("./model")),
    ...(await import("./serverWorkspace")),
  });
  /** Raw seed bytes: key order as createSeed writes it, not zod's output order. */
  async function rawLegacy(): Promise<StudioState> {
    const m = await mods();
    const seed = m.createSeed();
    const products = seed.products.map((p) => ({ ...p, status: "ready" as const }));
    const ids = products.slice(0, 2).map((p) => p.id);
    expect(ids.length).toBe(2);
    return { ...seed, products, releases: [], restoreBackup: undefined, site: { ...seed.site, generated: true, productIds: ids } };
  }
  /** Canonical (schema key order) legacy v1 state, as loadState would hold it. */
  async function legacyBase(): Promise<StudioState> {
    return stateSchema.parse(await rawLegacy()) as StudioState;
  }
  const TASK_KEY = `listing:site:${DEFAULT_SITE_ID}`;

  it("legacy read-back stays byte-identical and gains no local-only fields", async () => {
    const legacy = JSON.stringify(await legacyBase());
    expect(JSON.stringify(stateSchema.parse(JSON.parse(legacy)))).toBe(legacy);
    expect(legacy).not.toContain("siteMetadata");
    expect(legacy).not.toContain("listingSource");
  });

  it("v1 single-site backup imported twice yields identical draft, assortment and history", async () => {
    const m = await mods();
    const text = m.serializeBackup(await legacyBase());
    const a = m.importBackupForSites(text, NOW);
    const b = m.importBackupForSites(text, NOW);
    if (!a.ok || !b.ok) throw new Error("import refused");
    expect(a.state.site).toEqual(b.state.site);
    expect(a.state.site.productIds).toEqual(JSON.parse(text).site.productIds);
    expect(a.state.releases).toEqual(b.state.releases);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });

  it("A1 L93: rejects unknown site / flag / source references", async () => {
    const base = await legacyBase();
    const m = await mods();
    const ok = m.reconcileLocalSites(base, NOW);
    expect(stateSchema.safeParse(ok).success).toBe(true);
    const meta = req(ok.siteMetadata?.[0]);
    expect(stateSchema.safeParse({ ...ok, siteMetadata: [{ ...meta, siteId: "ghost" }] }).success).toBe(false);
    const badFlag = { ...meta, productFlags: [{ productId: "not-selected", publicationState: "assigned" as const, featured: false }] };
    expect(stateSchema.safeParse({ ...ok, siteMetadata: [badFlag] }).success).toBe(false);
    const badSource = { schemaVersion: 1 as const, revision: 1, sites: [{ siteId: "ghost", allowListing: true }] };
    expect(stateSchema.safeParse({ ...ok, listingSource: badSource }).success).toBe(false);
  });

  it("Q2=B: create/copy refused at 50, archive frees a slot, restore at 50 refused atomically", async () => {
    const m = await mods();
    let s = await legacyBase();
    for (let i = 0; i < SITE_LIMIT - 1; i++) {
      const r = m.createLocalSite(s, { id: `site-${i}`, slug: `s-${i}`, draft: s.site }, NOW);
      if (!r.ok) throw new Error(r.code);
      s = r.state;
    }
    expect(countNonArchivedSites(s)).toBe(SITE_LIMIT);
    const over = m.createLocalSite(s, { id: "site-x", slug: "s-x", draft: s.site }, NOW);
    expect(over).toMatchObject({ ok: false, code: "SITE_LIMIT_EXCEEDED" });
    expect(over.state).toBe(s);
    expect(m.copyLocalSite(s, "site-0", { id: "site-y", slug: "s-y" }, NOW)).toMatchObject({ ok: false, code: "SITE_LIMIT_EXCEEDED" });
    const archived = req(m.archiveLocalSite(s, "site-0", NOW).ok ? m.archiveLocalSite(s, "site-0", NOW).state : undefined);
    expect(req(archived.sites?.find((e) => e.id === "site-0")).archived).toBe(true);
    expect(req(m.findSiteMetadata(archived, "site-0")).lifecycleStatus).toBe("archived");
    const added = m.createLocalSite(archived, { id: "site-x", slug: "s-x", draft: s.site }, NOW);
    if (!added.ok) throw new Error(added.code);
    const refusedRestore = m.restoreLocalSite(added.state, "site-0", NOW);
    expect(refusedRestore).toMatchObject({ ok: false, code: "SITE_LIMIT_EXCEEDED" });
    expect(refusedRestore.state).toBe(added.state);
  });

  it("backup import refuses >50 non-archived sites and duplicate ids without truncation", async () => {
    const m = await mods();
    const base = await legacyBase();
    const many = { ...base, sites: Array.from({ length: SITE_LIMIT }, (_, i) => ({ id: `site-${i}`, slug: `s-${i}`, draft: base.site })) };
    expect(m.importBackupForSites(JSON.stringify(many), NOW)).toMatchObject({ ok: false, code: "SITE_LIMIT_EXCEEDED" });
    const dup = { ...base, sites: [{ id: "site-a", slug: "s-a", draft: base.site }, { id: "site-a", slug: "s-b", draft: base.site }] };
    expect(m.importBackupForSites(JSON.stringify(dup), NOW)).toMatchObject({ ok: false, code: "DUPLICATE_SITE_ID" });
    const reserved = { ...base, sites: [{ id: DEFAULT_SITE_ID, slug: "s-a", draft: base.site }] };
    expect(m.importBackupForSites(JSON.stringify(reserved), NOW)).toMatchObject({ ok: false, code: "DUPLICATE_SITE_ID" });
  });

  it("Q3=A: site-default can be archived, its draft is read-only, restore returns it to draft", async () => {
    const m = await mods();
    const base = m.reconcileLocalSites(await legacyBase(), NOW);
    const r = m.archiveLocalSite(base, DEFAULT_SITE_ID, NOW);
    if (!r.ok) throw new Error(r.code);
    expect(siteLifecycleStatus(r.state, DEFAULT_SITE_ID)).toBe("archived");
    expect(() => m.updateSiteDraft(r.state, DEFAULT_SITE_ID, { ...r.state.site, headline: "edited" })).toThrow(/SITE_ARCHIVED/);
    expect(() => m.createSiteRelease(r.state, DEFAULT_SITE_ID)).toThrow(/SITE_ARCHIVED/);
    const back = m.restoreLocalSite(r.state, DEFAULT_SITE_ID, NOW);
    if (!back.ok) throw new Error(back.code);
    expect(siteLifecycleStatus(back.state, DEFAULT_SITE_ID)).toBe("draft");
  });

  it("Q5=B / Q6=A / OQ-8=B listing, task and flags survive backup round-trip and restart", async () => {
    const m = await mods();
    const { vi } = await import("vitest");
    const s0 = m.reconcileLocalSites(await legacyBase(), NOW);
    expect(req(m.findSiteMetadata(s0)).lifecycleStatus).toBe("draft");
    const rel = m.createSiteRelease(s0, DEFAULT_SITE_ID);
    expect(rel.state.releases[0]?.productFlags).toEqual([]);
    let s = m.reconcileLocalSites(rel.state, NOW);
    expect(req(m.findSiteMetadata(s))).toMatchObject({ lifecycleStatus: "active", listing: { state: "listed" } });
    for (const id of s.site.productIds) {
      const r = m.setSiteProductFlag(s, DEFAULT_SITE_ID, { productId: id, publicationState: "excluded", featured: true }, LATER);
      if (!r.ok) throw new Error(r.code);
      s = r.state;
    }
    expect(req(m.findSiteMetadata(s)).listing).toMatchObject({ state: "delisted", reason: "NO_READY_PRODUCT" });
    expect(s.tasks.find((t) => t.dedupeKey === TASK_KEY)).toMatchObject({ state: "todo", linkedSiteId: DEFAULT_SITE_ID });
    for (const id of s.site.productIds) {
      const r = m.setSiteProductFlag(s, DEFAULT_SITE_ID, { productId: id, publicationState: "assigned", featured: false }, LATER);
      if (!r.ok) throw new Error(r.code);
      s = r.state;
    }
    // Recovery never auto-relists.
    expect(req(m.findSiteMetadata(s)).listing).toMatchObject({ state: "delisted", reason: "RELIST_REQUIRED" });
    const round = m.parseBackup(m.serializeBackup(s));
    if (!round.ok) throw new Error(round.reason);
    expect(round.state).toEqual(s);
    const relisted = m.relistLocalSite(s, DEFAULT_SITE_ID, { expectedRevision: req(m.findSiteMetadata(s)).siteRevision, confirm: true }, LATER);
    if (!relisted.ok) throw new Error(relisted.code);
    expect(relisted.state.tasks.find((t) => t.dedupeKey === TASK_KEY)?.state).toBe("done");
    const held = m.delistLocalSite(relisted.state, DEFAULT_SITE_ID, req(m.findSiteMetadata(relisted.state)).siteRevision, LATER);
    if (!held.ok) throw new Error(held.code);
    expect(req(m.findSiteMetadata(held.state)).listing.reason).toBe("MANUAL_HOLD");
    expect(held.state.tasks.filter((t) => t.dedupeKey === TASK_KEY)).toHaveLength(1);
    expect(held.state.tasks.find((t) => t.dedupeKey === TASK_KEY)?.state).toBe("todo");
    const mem = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => void mem.set(k, v),
        removeItem: (k: string) => void mem.delete(k),
      },
    });
    try {
      m.saveState(held.state);
      expect(m.loadState()).toEqual(held.state);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("OQ-8=B release restore: legacy snapshot resolves to defaults, prior flags kept in backup", async () => {
    const m = await mods();
    const s0 = m.reconcileLocalSites(await legacyBase(), NOW);
    const rel = m.createSiteRelease(s0, DEFAULT_SITE_ID).state;
    const legacyRelease = { ...req(rel.releases[0]) };
    delete legacyRelease.productFlags;
    const withLegacy = { ...rel, releases: [legacyRelease] };
    const pid = req(withLegacy.site.productIds[0]);
    const flagged = m.setSiteProductFlag(withLegacy, DEFAULT_SITE_ID, { productId: pid, publicationState: "published", featured: true }, NOW);
    if (!flagged.ok) throw new Error(flagged.code);
    const productsBefore = JSON.stringify(flagged.state.products);
    const restored = m.restoreSiteRelease(flagged.state, DEFAULT_SITE_ID, legacyRelease.id).state;
    expect(req(m.findSiteMetadata(restored)).productFlags).toEqual([]);
    expect(productFlagFor(req(m.findSiteMetadata(restored)).productFlags, pid)).toMatchObject({ publicationState: "assigned", featured: false });
    expect(restored.restoreBackup?.productFlags).toEqual([{ productId: pid, publicationState: "published", featured: true }]);
    expect(JSON.stringify(restored.products)).toBe(productsBefore);
    expect(restored.releases.length).toBe(2);
  });

  it("source tick: quarter-hour boundary, catch-up once, repeat no-op, veto before first release, invalid source rollback", async () => {
    const m = await mods();
    const s0 = m.reconcileLocalSites(await legacyBase(), NOW);
    const t0 = Date.parse(NOW);
    const first = m.runListingTick(s0, t0);
    expect(first.ran).toBe(true);
    const repeat = m.runListingTick(first.state, t0 + 60_000, first.lastQuarter);
    expect(repeat.ran).toBe(false);
    expect(repeat.state).toBe(first.state);
    const catchUp = m.runListingTick(first.state, t0 + 5 * LISTING_TICK_MS, first.lastQuarter);
    expect(catchUp.ran).toBe(true);
    expect(m.runListingTick(catchUp.state, t0 + 5 * LISTING_TICK_MS + 1, catchUp.lastQuarter).ran).toBe(false);
    const veto = m.replaceLocalListingSource(s0, { schemaVersion: 1, revision: 1, sites: [{ siteId: DEFAULT_SITE_ID, allowListing: false }] }, NOW);
    if (!veto.ok) throw new Error(veto.code);
    const released = m.reconcileLocalSites(m.createSiteRelease(veto.state, DEFAULT_SITE_ID).state, LATER);
    expect(req(m.findSiteMetadata(released)).listing).toMatchObject({ state: "unlisted", reason: "SOURCE_BLOCKED" });
    const bad = m.replaceLocalListingSource(released, { schemaVersion: 1, revision: 3, sites: [] }, LATER);
    expect(bad).toMatchObject({ ok: false, code: "VERSION_CONFLICT" });
    expect(bad.state).toBe(released);
  });

  it("serverWorkspace: a raw legacy payload validates and parses byte for byte, zero defaults", async () => {
    const m = await mods();
    const rawStateJson = JSON.stringify(await rawLegacy());
    const tenant = { id: "t1", slug: "t", name: "T", dailyBudgetUsdMicros: 0, aiCircuitOpen: false };
    const payloadText = `{"tenant":${JSON.stringify(tenant)},"tenantId":"t1","role":"owner","permissions":[],"revision":1,"updatedAt":"${NOW}","state":${rawStateJson}}`;
    const v = m.validateServerWorkspace(JSON.parse(payloadText), "t1");
    if (!v.ok) throw v.error;
    expect(JSON.stringify(v.workspace.state)).toBe(rawStateJson);
    expect(JSON.stringify(m.parseServerWorkspace(JSON.parse(payloadText), "t1").state)).toBe(rawStateJson);
    expect(rawStateJson).not.toMatch(/siteMetadata|listingSource|"sites"|restoreBackupsBySite|productFlags/);
  });

  it("A1 §2 L31: archive, restore and an auto-delisting flag change each bump siteRevision exactly once", async () => {
    const m = await mods();
    const rev = (s: StudioState, id = DEFAULT_SITE_ID) => req(m.findSiteMetadata(s, id)).siteRevision;
    const s0 = m.reconcileLocalSites(await legacyBase(), NOW);
    const listed = m.reconcileLocalSites(m.createSiteRelease(s0, DEFAULT_SITE_ID).state, NOW);
    expect(req(m.findSiteMetadata(listed)).listing.state).toBe("listed");
    const archived = m.archiveLocalSite(listed, DEFAULT_SITE_ID, LATER);
    if (!archived.ok) throw new Error(archived.code);
    expect(req(m.findSiteMetadata(archived.state)).listing.state).toBe("delisted");
    expect(rev(archived.state)).toBe(rev(listed) + 1);
    const restored = m.restoreLocalSite(archived.state, DEFAULT_SITE_ID, LATER);
    if (!restored.ok) throw new Error(restored.code);
    expect(siteLifecycleStatus(restored.state, DEFAULT_SITE_ID)).toBe("active");
    expect(rev(restored.state)).toBe(rev(archived.state) + 1);
    const [p1, p2] = listed.site.productIds;
    const one = m.setSiteProductFlag(listed, DEFAULT_SITE_ID, { productId: req(p1), publicationState: "excluded", featured: false }, LATER);
    if (!one.ok) throw new Error(one.code);
    expect(req(m.findSiteMetadata(one.state)).listing.state).toBe("listed");
    expect(rev(one.state)).toBe(rev(listed) + 1);
    const two = m.setSiteProductFlag(one.state, DEFAULT_SITE_ID, { productId: req(p2), publicationState: "excluded", featured: false }, LATER);
    if (!two.ok) throw new Error(two.code);
    expect(req(m.findSiteMetadata(two.state)).listing).toMatchObject({ state: "delisted", reason: "NO_READY_PRODUCT" });
    expect(rev(two.state)).toBe(rev(one.state) + 1);
  });

  it("OQ-8=B §3.4: deleteMasterProduct prunes default + affected sibling, keeps others and release history", async () => {
    const m = await mods();
    const base = m.reconcileLocalSites(await legacyBase(), NOW);
    const p1 = req(base.site.productIds[0]);
    const p2 = req(base.site.productIds[1]);
    const a = m.createLocalSite(base, { id: "site-a", slug: "s-a", draft: base.site }, NOW);
    if (!a.ok) throw new Error(a.code);
    const b = m.createLocalSite(a.state, { id: "site-b", slug: "s-b", draft: { ...base.site, productIds: [p2] } }, NOW);
    if (!b.ok) throw new Error(b.code);
    const fd = m.setSiteProductFlag(b.state, DEFAULT_SITE_ID, { productId: p1, publicationState: "published", featured: true }, NOW);
    if (!fd.ok) throw new Error(fd.code);
    const fa = m.setSiteProductFlag(fd.state, "site-a", { productId: p1, publicationState: "excluded", featured: true }, NOW);
    if (!fa.ok) throw new Error(fa.code);
    const s = m.reconcileLocalSites(m.createSiteRelease(fa.state, DEFAULT_SITE_ID).state, NOW);
    expect(req(s.releases[0]).products.some((p) => p.id === p1)).toBe(true);
    const releasesBefore = JSON.stringify(s.releases);
    const out = m.deleteMasterProduct(s, p1, LATER);
    expect(out.products.some((p) => p.id === p1)).toBe(false);
    expect(out.site.productIds).toEqual([p2]);
    expect(req(out.sites?.find((e) => e.id === "site-a")).draft.productIds).toEqual([p2]);
    for (const id of [DEFAULT_SITE_ID, "site-a"]) {
      const meta = req(m.findSiteMetadata(out, id));
      expect(meta.productFlags.some((f) => f.productId === p1)).toBe(false);
      expect(meta.siteRevision).toBe(req(m.findSiteMetadata(s, id)).siteRevision + 1);
    }
    expect(m.findSiteMetadata(out, "site-b")).toEqual(m.findSiteMetadata(s, "site-b"));
    expect(out.sites?.find((e) => e.id === "site-b")).toEqual(s.sites?.find((e) => e.id === "site-b"));
    expect(JSON.stringify(out.releases)).toBe(releasesBefore);
    expect(m.deleteMasterProduct(out, p1, LATER)).toBe(out);
    const readded = { ...out, products: [...out.products, req(s.products.find((p) => p.id === p1))] };
    const reselected = m.updateSiteDraft(readded, DEFAULT_SITE_ID, { ...readded.site, productIds: [p2, p1] });
    expect(productFlagFor(req(m.findSiteMetadata(reselected)).productFlags, p1)).toEqual({ productId: p1, publicationState: "assigned", featured: false });
  });

  it("OQ-8=B: restoreSiteRelease appends a flagged effective-ready snapshot; legacy createRelease adds flags only with metadata", async () => {
    const m = await mods();
    const s0 = m.reconcileLocalSites(await legacyBase(), NOW);
    const p1 = req(s0.site.productIds[0]);
    const p2 = req(s0.site.productIds[1]);
    const flagged = m.setSiteProductFlag(s0, DEFAULT_SITE_ID, { productId: p1, publicationState: "excluded", featured: false }, NOW);
    if (!flagged.ok) throw new Error(flagged.code);
    const flags = [{ productId: p1, publicationState: "excluded", featured: false }];
    const rel = m.createSiteRelease(flagged.state, DEFAULT_SITE_ID).state;
    const restored = m.restoreSiteRelease(rel, DEFAULT_SITE_ID, req(rel.releases[0]).id).state;
    const appended = req(restored.releases[0]);
    expect(appended.productFlags).toEqual(flags);
    expect(appended.products.map((p) => p.id)).toEqual([p2]);
    const legacy = await legacyBase();
    const plain = m.createReleaseWithOutcome(legacy, "local").state;
    expect("productFlags" in req(plain.releases[0])).toBe(false);
    expect(JSON.stringify(plain)).not.toMatch(/productFlags|siteMetadata/);
    const withMeta = m.createReleaseWithOutcome(flagged.state, "local").state;
    expect(req(withMeta.releases[0]).productFlags).toEqual(flags);
  });

  it("serializeBackup prunes orphaned flags so the backup re-imports", async () => {
    const m = await mods();
    const s0 = m.reconcileLocalSites(await legacyBase(), NOW);
    const p1 = req(s0.site.productIds[0]);
    const p2 = req(s0.site.productIds[1]);
    const flagged = m.setSiteProductFlag(s0, DEFAULT_SITE_ID, { productId: p1, publicationState: "published", featured: true }, NOW);
    if (!flagged.ok) throw new Error(flagged.code);
    const orphaned = { ...flagged.state, site: { ...flagged.state.site, productIds: [p2] } };
    expect(stateSchema.safeParse(orphaned).success).toBe(false);
    const text = m.serializeBackup(orphaned);
    expect(text).not.toContain(`"productId": "${p1}"`);
    expect(m.parseBackup(text).ok).toBe(true);
    expect(m.importBackupForSites(text, NOW).ok).toBe(true);
  });

  it("A1 L44: stripLocalMultiSiteFields drops local-only fields; a pure legacy payload stays identical", async () => {
    const m = await mods();
    const legacy = await legacyBase();
    const legacyText = JSON.stringify(legacy);
    expect(m.stripLocalMultiSiteFields(legacy)).toBe(legacy);
    expect(JSON.stringify(m.stripLocalMultiSiteFields(legacy))).toBe(legacyText);
    const created = m.createLocalSite(m.reconcileLocalSites(legacy, NOW), { id: "site-a", slug: "s-a", draft: legacy.site }, NOW);
    if (!created.ok) throw new Error(created.code);
    const sourced = m.replaceLocalListingSource(created.state, { schemaVersion: 1, revision: 1, sites: [{ siteId: "site-a", allowListing: true }] }, NOW);
    if (!sourced.ok) throw new Error(sourced.code);
    const local = { ...sourced.state, restoreBackupsBySite: {} };
    const keys = ["listingSource", "siteMetadata", "sites", "restoreBackupsBySite"];
    for (const k of keys) expect(k in local).toBe(true);
    const stripped = m.stripLocalMultiSiteFields(local);
    for (const k of keys) expect(k in stripped).toBe(false);
    for (const k of keys) expect(k in local).toBe(true);
    expect(stripped.site).toEqual(local.site);
    expect(stripped.products).toEqual(local.products);
  });
});