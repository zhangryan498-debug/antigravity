import { describe, expect, it, vi } from "vitest";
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
import { z } from "zod";
import {
  CloudApiError,
  archiveSiteOnServer,
  createSiteOnServer,
  createSiteReleaseOnServer,
  createSiteWithRetry,
  deleteSiteMemberRoleOnServer,
  delistSiteOnServer,
  fetchAuthMe,
  fetchListingSourceOnServer,
  fetchSiteDetail,
  fetchSiteManifestOnServer,
  generateSuggestion,
  getSiteMemberRoleOnServer,
  listSiteMembersOnServer,
  listSitesOnServer,
  migrateLocalBackupToServer,
  normalizeReadinessKey,
  patchSiteOnServer,
  patchSiteWithConflictRetention,
  pushWorkspace,
  putListingSourceOnServer,
  putSiteMemberRoleOnServer,
  readinessKeyForSite,
  relistSiteOnServer,
  restoreSiteOnServer,
  restoreSiteReleaseOnServer,
  suggestionTargetSiteId,
  uploadLocalSiteToCloud,
  type CloudSession,
  type LocalSiteUploadConfirmation,
} from "./cloudClient";
import { CloudRequestGuard, SiteRequestFence, runFencedResult } from "./cloudRequestGuard";
import { hasLocalMultiSiteData, stripLocalMultiSiteFields } from "./serverWorkspace";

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

  function expectListingTitle(title: string, siteId: string, label: string) {
    expect(title).toBe(`站点「${label}」已移出收录，恢复后需人工确认重新收录`);
    expect(title).not.toContain(siteId);
    expect(title).not.toMatch(/site-default|已下架|重新上架/);
  }

  const legacyListingTitle = "站点 site-default 已下架，确认后需人工重新上架";

  function expectSingleListingTask(state: StudioState, original: StudioState["tasks"][number], status: "todo" | "done") {
    const rows = state.tasks.filter((t) => t.dedupeKey === TASK_KEY);
    expect(rows).toHaveLength(1);
    const task = req(rows[0]);
    expectListingTitle(task.title, DEFAULT_SITE_ID, req(state.siteMetadata?.[0]).name);
    expect(task).toEqual({ ...original, title: task.title, state: status });
  }

  it("DEF-COPY-04 refreshes a completed legacy task on listed backup import and keeps manual reopen", async () => {
    const m = await mods();
    const listed = await listedDefault();
    expect(req(m.findSiteMetadata(listed)).listing.state).toBe("listed");
    expect(listed.tasks.some((t) => t.dedupeKey === TASK_KEY)).toBe(false);
    const original = {
      id: "legacy-listing", dedupeKey: TASK_KEY, title: legacyListingTitle, state: "done",
      linkedSiteId: DEFAULT_SITE_ID, linkedView: "site", source: "listing",
      description: "保留历史说明", priority: "normal",
    } as const;
    listed.tasks.push(original);
    const imported = m.parseBackup(JSON.stringify(listed), LATER);
    if (!imported.ok) throw new Error(imported.reason);
    expectSingleListingTask(imported.state, original, "done");
    const reopened = m.transitionTask(imported.state, original.id, "reopen");
    expectSingleListingTask(reopened, original, "todo");
    expectSingleListingTask(m.reconcileLocalSites(reopened, LATER), original, "todo");
  });

  it("DEF-COPY-04 refreshes only an existing task on confirmed re-list", async () => {
    const m = await mods();
    const listed = await listedDefault();
    const held = m.delistLocalSite(listed, DEFAULT_SITE_ID, req(m.findSiteMetadata(listed)).siteRevision, NOW);
    if (!held.ok) throw new Error(held.code);
    const task = req(held.state.tasks.find((t) => t.dedupeKey === TASK_KEY));
    task.title = legacyListingTitle;
    task.priority = "normal";
    task.description = "保留历史说明";
    const original = { ...task };
    const command = { expectedRevision: req(m.findSiteMetadata(held.state)).siteRevision, confirm: true };
    const resolved = m.relistLocalSite(held.state, DEFAULT_SITE_ID, command, LATER);
    if (!resolved.ok) throw new Error(resolved.code);
    expectSingleListingTask(resolved.state, original, "done");

    const empty = { ...held.state, tasks: held.state.tasks.filter((t) => t.dedupeKey !== TASK_KEY) };
    const relisted = m.relistLocalSite(empty, DEFAULT_SITE_ID, command, LATER);
    if (!relisted.ok) throw new Error(relisted.code);
    expect(relisted.state.tasks).toEqual(empty.tasks);
    expect(m.reconcileLocalSites(relisted.state, LATER).tasks).toEqual(empty.tasks);
  });

  it.each([
    [DEFAULT_SITE_ID, "  North site-default  ", "默认站点"],
    ["site-east", "  East site-east  ", "当前站点"],
    ["site-east", "  East site-default shop  ", "当前站点"],
  ])("DEF-COPY-04 hides embedded identifiers for %s named %s on insert and refresh", async (id, name, label) => {
    const m = await mods();
    let base = await listedDefault();
    if (id === DEFAULT_SITE_ID) {
      req(m.findSiteMetadata(base)).name = name;
    } else {
      const created = m.createLocalSite(base, { id, slug: "east-shop", name, draft: base.site }, NOW);
      if (!created.ok) throw new Error(created.code);
      base = created.state;
      req(base.sites?.[0]).name = name;
    }
    const held = m.delistLocalSite(base, id, req(m.findSiteMetadata(base, id)).siteRevision, LATER);
    if (!held.ok) throw new Error(held.code);
    const task = req(held.state.tasks.find((t) => t.dedupeKey === `listing:site:${id}`));
    expectListingTitle(task.title, id, label);
    task.title = legacyListingTitle;
    const refreshed = m.reconcileLocalSites(held.state, LATER);
    expectListingTitle(req(refreshed.tasks.find((t) => t.id === task.id)).title, id, label);
  });

  it("DEF-COPY-04 refreshes the default listing task on rename and legacy reopen", async () => {
    const m = await mods();
    const base = m.reconcileLocalSites(await legacyBase(), NOW);
    const meta = req(m.findSiteMetadata(base));
    meta.name = "   ";
    const held = m.delistLocalSite(base, DEFAULT_SITE_ID, meta.siteRevision, NOW);
    if (!held.ok) throw new Error(held.code);
    const task = req(held.state.tasks.find((t) => t.dedupeKey === TASK_KEY));
    expectListingTitle(task.title, DEFAULT_SITE_ID, "默认站点");

    req(m.findSiteMetadata(held.state)).name = "  北区总店  ";
    const renamed = m.reconcileLocalSites(held.state, LATER);
    const updated = req(renamed.tasks.find((t) => t.id === task.id));
    expectListingTitle(updated.title, DEFAULT_SITE_ID, "北区总店");
    updated.title = legacyListingTitle;
    updated.state = "done";
    const reopened = m.reconcileLocalSites(renamed, LATER).tasks.filter((t) => t.dedupeKey === TASK_KEY);
    expect(reopened).toHaveLength(1);
    expect(reopened[0]).toMatchObject({
      id: task.id, state: "todo", linkedSiteId: DEFAULT_SITE_ID, linkedView: "site", source: "listing", priority: "high",
    });
    expectListingTitle(req(reopened[0]).title, DEFAULT_SITE_ID, "北区总店");
  });

  it("DEF-COPY-04 uses the sibling name while keeping the listing key and link", async () => {
    const m = await mods();
    const base = await legacyBase();
    const id = "site-east";
    const created = m.createLocalSite(base, { id, slug: "east-shop", name: " 东区店 ", draft: base.site }, NOW);
    if (!created.ok) throw new Error(created.code);
    const held = m.delistLocalSite(created.state, id, req(m.findSiteMetadata(created.state, id)).siteRevision, LATER);
    if (!held.ok) throw new Error(held.code);
    const task = req(held.state.tasks.find((t) => t.dedupeKey === `listing:site:${id}`));
    expect(task.linkedSiteId).toBe(id);
    expectListingTitle(task.title, id, "东区店");
    req(held.state.sites?.[0]).name = "";
    const updated = m.reconcileLocalSites(held.state, LATER);
    expectListingTitle(req(updated.tasks.find((t) => t.id === task.id)).title, id, "当前站点");
  });

  it("DEF-COPY-04 falls back when metadata is missing or carries an ID as the name", async () => {
    const m = await mods();
    const base = await legacyBase();
    expectListingTitle(m.listingTaskTitle(base, DEFAULT_SITE_ID), DEFAULT_SITE_ID, "默认站点");
    expectListingTitle(m.listingTaskTitle(base, "site-unknown"), "site-unknown", "当前站点");
    const state = m.reconcileLocalSites(base, NOW);
    req(m.findSiteMetadata(state)).name = DEFAULT_SITE_ID;
    expectListingTitle(m.listingTaskTitle(state, DEFAULT_SITE_ID), DEFAULT_SITE_ID, "默认站点");
  });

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

  const memoryWindow = () => {
    const mem = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => void mem.set(k, v),
        removeItem: (k: string) => void mem.delete(k),
      },
    });
    return mem;
  };
  const openListingTasks = (s: StudioState) =>
    s.tasks.filter((t) => t.dedupeKey === TASK_KEY && t.state !== "done");
  async function listedDefault(): Promise<StudioState> {
    const m = await mods();
    const s0 = m.reconcileLocalSites(await legacyBase(), NOW);
    return m.reconcileLocalSites(m.createSiteRelease(s0, DEFAULT_SITE_ID).state, NOW);
  }

  it("Blocker 2: parseBackup enforces raw identity and the 50-site cap before normalization", async () => {
    const m = await mods();
    const base = await legacyBase();
    const sibs = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: "site-" + String(i), slug: "s-" + String(i), draft: base.site }));
    expect(m.parseBackup(JSON.stringify({ ...base, sites: sibs(SITE_LIMIT - 1) })).ok).toBe(true);
    const over = { ...base, sites: sibs(SITE_LIMIT) };
    expect(m.parseBackup(JSON.stringify(over))).toMatchObject({ ok: false, code: "SITE_LIMIT_EXCEEDED" });
    const withArchived = [...sibs(SITE_LIMIT - 1), { id: "site-arch", slug: "s-arch", archived: true, draft: base.site }];
    expect(m.parseBackup(JSON.stringify({ ...base, sites: withArchived })).ok).toBe(true);
    const dup = { ...base, sites: [{ id: "site-a", slug: "s-a", draft: base.site }, { id: "site-a", slug: "s-b", draft: base.site }] };
    expect(m.parseBackup(JSON.stringify(dup))).toMatchObject({ ok: false, code: "DUPLICATE_SITE_ID" });
    const reserved = { ...base, sites: [{ id: DEFAULT_SITE_ID, slug: "s-a", draft: base.site }] };
    expect(m.parseBackup(JSON.stringify(reserved))).toMatchObject({ ok: false, code: "DUPLICATE_SITE_ID" });
    const legacyText = JSON.stringify(base);
    const legacy = m.parseBackup(legacyText);
    if (!legacy.ok) throw new Error(legacy.reason);
    expect(JSON.stringify(legacy.state)).toBe(legacyText);
    expect("siteMetadata" in legacy.state).toBe(false);
    const mem = memoryWindow();
    try {
      m.saveState(base);
      const before = mem.get(m.STORAGE_KEY);
      expect(before).toBe(legacyText);
      expect(m.parseBackup(JSON.stringify(over)).ok).toBe(false);
      expect(m.parseBackup(JSON.stringify(dup)).ok).toBe(false);
      expect(m.importBackupForSites(JSON.stringify(over), NOW).ok).toBe(false);
      expect(mem.get(m.STORAGE_KEY)).toBe(before);
      expect(m.loadState()).toEqual(base);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("Blocker 3: a listed draft losing generation holds immediately and through save/load before a tick", async () => {
    const m = await mods();
    const listed = await listedDefault();
    expect(req(m.findSiteMetadata(listed)).listing.state).toBe("listed");
    const lost = m.updateSiteDraft(listed, DEFAULT_SITE_ID, { ...listed.site, generated: false }, LATER);
    expect(req(m.findSiteMetadata(lost)).listing).toMatchObject({ state: "delisted", source: "auto", reason: "DRAFT_NOT_GENERATED" });
    expect(openListingTasks(lost)).toHaveLength(1);
    const stale = { ...listed, site: { ...listed.site, generated: false } };
    const viaBackup = m.parseBackup(JSON.stringify(stale), LATER);
    if (!viaBackup.ok) throw new Error(viaBackup.reason);
    expect(req(m.findSiteMetadata(viaBackup.state)).listing).toMatchObject({ state: "delisted", reason: "DRAFT_NOT_GENERATED" });
    memoryWindow();
    try {
      m.saveState(lost, LATER);
      const reopened = m.loadState();
      expect(req(m.findSiteMetadata(reopened)).listing).toMatchObject({ state: "delisted", source: "auto" });
      expect(openListingTasks(reopened)).toHaveLength(1);
      const recovered = m.updateSiteDraft(reopened, DEFAULT_SITE_ID, { ...reopened.site, generated: true }, LATER);
      expect(req(m.findSiteMetadata(recovered)).listing).toMatchObject({ state: "delisted", source: "auto", reason: "RELIST_REQUIRED" });
      expect(openListingTasks(recovered)).toHaveLength(1);
      expect(recovered.tasks.filter((t) => t.dedupeKey === TASK_KEY)).toHaveLength(1);
      const relisted = m.relistLocalSite(
        recovered,
        DEFAULT_SITE_ID,
        { expectedRevision: req(m.findSiteMetadata(recovered)).siteRevision, confirm: true },
        LATER,
      );
      if (!relisted.ok) throw new Error(relisted.code);
      expect(req(m.findSiteMetadata(relisted.state)).listing.state).toBe("listed");
      expect(openListingTasks(relisted.state)).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("Blocker 3: saveState reconciles a demoted product, is idempotent, and leaves pure legacy bytes alone", async () => {
    const m = await mods();
    const listed = await listedDefault();
    const demoted = { ...listed, products: listed.products.map((p) => ({ ...p, status: "review" as const })) };
    const mem = memoryWindow();
    try {
      m.saveState(demoted, LATER);
      const reopened = m.loadState();
      const meta = req(m.findSiteMetadata(reopened));
      expect(meta.listing).toMatchObject({ state: "delisted", source: "auto", reason: "NO_READY_PRODUCT" });
      expect(openListingTasks(reopened)).toHaveLength(1);
      m.saveState(reopened, LATER);
      const again = m.loadState();
      expect(req(m.findSiteMetadata(again)).siteRevision).toBe(meta.siteRevision);
      expect(again.tasks.filter((t) => t.dedupeKey === TASK_KEY)).toHaveLength(1);
      expect(again).toEqual(reopened);
      const legacy = await legacyBase();
      m.saveState(legacy, LATER);
      expect(mem.get(m.STORAGE_KEY)).toBe(JSON.stringify(legacy));
      expect(mem.get(m.STORAGE_KEY)).not.toContain("siteMetadata");
    } finally {
      vi.unstubAllGlobals();
    }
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

// ===== M2-S6b Slice 3: cloud sync client =====
// Request-body contracts pinned to server/src/contracts.ts and the route
// handlers in server/src/app.ts at f60e191d (mirrored; server/ is read-only).
const templateContract = z.enum(["atelier", "soft", "objects", "monochrome", "botanica"]);
const revisionContract = z.number().int().safe().positive();
const createSiteContract = z
  .object({
    name: z.string().trim().min(1).max(80),
    slug: z.string().min(2).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
    template: templateContract.optional(),
    sourceSiteId: z.string().min(1).optional(),
  })
  .strict();
const siteDraftContract = z
  .object({
    brand: z.string().trim().min(1).max(40),
    template: templateContract,
    kicker: z.string().max(100),
    headline: z.string().trim().min(1).max(160),
    description: z.string().max(600),
    cta: z.string().trim().min(1).max(60),
    generated: z.boolean(),
    productIds: z.array(z.string()),
    radiusStyle: z.enum(["sharp", "soft", "pill"]).optional(),
    density: z.enum(["spacious", "balanced", "compact"]).optional(),
    trustBadges: z.array(z.string().max(40)).max(4).optional(),
    brandStory: z.string().max(1200).optional(),
    faqItems: z
      .array(z.object({ q: z.string().trim().min(1).max(120), a: z.string().trim().min(1).max(400) }).strict())
      .max(6)
      .optional(),
    shippingPolicy: z.string().max(1200).optional(),
    externalStoreUrl: z.string().max(300).optional(),
  })
  .strict();
const patchSiteContract = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    slug: z.string().min(2).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
    expectedRevision: revisionContract.optional(),
    draft: siteDraftContract.optional(),
    productFlags: z
      .array(
        z
          .object({
            productId: z.string().min(1),
            publicationState: z.enum(["assigned", "published", "excluded"]),
            featured: z.boolean(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();
const revisionBodyContract = z.object({ expectedRevision: revisionContract.optional() }).strict();
const relistBodyContract = z
  .object({ expectedRevision: revisionContract.optional(), confirm: z.literal(true) })
  .strict();
const listingSourceContract = z
  .object({
    schemaVersion: z.literal(1),
    revision: revisionContract,
    sites: z.array(z.object({ siteId: z.string().min(1), allowListing: z.boolean() }).strict()),
  })
  .strict();
const grantPutContract = z
  .object({
    role: z.enum(["owner", "admin", "merchandiser", "editor", "operator", "reviewer", "viewer"]),
    expectedRevision: revisionContract.optional(),
  })
  .strict();
const IF_MATCH_CONTRACT = /^"[0-9]+"$/;

const SESSION: CloudSession = {
  token: "tok-1",
  user: { id: "u-1", email: "owner@example.test", displayName: "Owner" },
  tenant: { id: "t 1", slug: "t1", name: "T1", dailyBudgetUsdMicros: 0, aiCircuitOpen: false },
  role: "owner",
  permissions: [],
};
const TENANT_PATH = "/api/v1/tenants/t%201";

type FakeReply = { status?: number; body?: unknown; text?: string } | Error;
type FakeCall = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
  rawBody?: string;
};

function fakeFetch(replies: FakeReply[]) {
  const calls: FakeCall[] = [];
  const queue = [...replies];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const rawBody = typeof init?.body === "string" ? init.body : undefined;
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: { ...((init?.headers ?? {}) as Record<string, string>) },
      body: rawBody === undefined ? undefined : JSON.parse(rawBody),
      rawBody,
    });
    const next = queue.shift() ?? { body: {} };
    if (next instanceof Error) throw next;
    return new Response(next.text ?? JSON.stringify(next.body ?? {}), {
      status: next.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  return { calls, impl };
}

const errorReply = (status: number, code: string): FakeReply => ({
  status,
  body: { error: { code, message: code, currentRevision: 7 } },
});

function legacyState(): StudioState {
  return {
    schemaVersion: 1,
    products: [
      {
        id: "p-1",
        name: "Alpha Tote",
        sku: "ALP-001",
        category: "Carry",
        priceCents: 1000,
        stock: 3,
        description: "d",
        seoTitle: "s",
        status: "ready",
        updatedAt: NOW,
        palette: "sand",
      },
    ],
    site: {
      brand: "B",
      template: "atelier",
      kicker: "",
      headline: "Default headline",
      description: "",
      cta: "Go",
      generated: true,
      productIds: ["p-1"],
    },
    workflows: [],
    tasks: [],
    runs: [],
    releases: [],
  } as unknown as StudioState;
}

function multiSiteState(): StudioState {
  const base = legacyState();
  return {
    ...base,
    sites: [
      {
        id: "s-local",
        slug: "tea-room",
        archived: false,
        draft: { ...base.site, headline: "Sibling headline", productIds: ["p-1", "p-gone"] },
      },
      {
        id: "s-other",
        slug: "other-room",
        archived: false,
        draft: { ...base.site, headline: "Other sibling headline" },
      },
    ],
    siteMetadata: [
      {
        siteId: "s-local",
        name: "Tea",
        slug: "tea-room",
        lifecycleStatus: "draft",
        siteRevision: 2,
        listing: INITIAL_LISTING,
        productFlags: [
          { productId: "p-1", publicationState: "published", featured: true },
          { productId: "p-gone", publicationState: "excluded", featured: false },
        ],
      },
    ],
    listingSource: { schemaVersion: 1, revision: 4, sites: [{ siteId: "s-local", allowListing: false }] },
    restoreBackupsBySite: {},
  } as unknown as StudioState;
}

const DRAFT = legacyState().site;

type RouteCase = {
  name: string;
  call: (impl: typeof fetch) => Promise<unknown>;
  method: string;
  url: string;
  body?: z.ZodTypeAny;
  headers?: Record<string, string>;
};

const routeCases: RouteCase[] = [
  {
    name: "GET /auth/me",
    call: (f) => fetchAuthMe(SESSION, { fetchImpl: f }),
    method: "GET",
    url: "/api/v1/auth/me",
  },
  {
    name: "GET /sites with every query key",
    call: (f) =>
      listSitesOnServer(
        SESSION,
        { limit: 10, cursor: "abc", listingState: "listed", lifecycleStatus: "active", q: "tea" },
        { fetchImpl: f },
      ),
    method: "GET",
    url: `${TENANT_PATH}/sites?limit=10&cursor=abc&listingState=listed&lifecycleStatus=active&q=tea`,
  },
  {
    name: "POST /sites",
    call: (f) =>
      createSiteOnServer(
        SESSION,
        { name: "Tea", slug: "tea-room", template: "soft", sourceSiteId: "site-default" },
        "key-1",
        { fetchImpl: f },
      ),
    method: "POST",
    url: `${TENANT_PATH}/sites`,
    body: createSiteContract,
    headers: { "Idempotency-Key": "key-1" },
  },
  {
    name: "GET /sites/:siteId",
    call: (f) => fetchSiteDetail(SESSION, "s/1", { fetchImpl: f }),
    method: "GET",
    url: `${TENANT_PATH}/sites/s%2F1`,
  },
  {
    name: "PATCH /sites/:siteId",
    call: (f) =>
      patchSiteOnServer(
        SESSION,
        "s-1",
        {
          name: "Tea",
          slug: "tea",
          draft: DRAFT,
          productFlags: [{ productId: "p-1", publicationState: "published", featured: true }],
          expectedRevision: 3,
        },
        { fetchImpl: f },
      ),
    method: "PATCH",
    url: `${TENANT_PATH}/sites/s-1`,
    body: patchSiteContract,
  },
  {
    name: "POST /sites/:siteId/archive",
    call: (f) => archiveSiteOnServer(SESSION, "s-1", 2, { fetchImpl: f }),
    method: "POST",
    url: `${TENANT_PATH}/sites/s-1/archive`,
    body: revisionBodyContract,
  },
  {
    name: "POST /sites/:siteId/restore",
    call: (f) => restoreSiteOnServer(SESSION, "s-1", 2, { fetchImpl: f }),
    method: "POST",
    url: `${TENANT_PATH}/sites/s-1/restore`,
    body: revisionBodyContract,
  },
  {
    name: "POST /sites/:siteId/delist",
    call: (f) => delistSiteOnServer(SESSION, "s-1", 2, { fetchImpl: f }),
    method: "POST",
    url: `${TENANT_PATH}/sites/s-1/delist`,
    body: revisionBodyContract,
  },
  {
    name: "POST /sites/:siteId/relist",
    call: (f) => relistSiteOnServer(SESSION, "s-1", 2, { fetchImpl: f, confirm: true }),
    method: "POST",
    url: `${TENANT_PATH}/sites/s-1/relist`,
    body: relistBodyContract,
  },
  {
    name: "GET /sites/listing-source",
    call: (f) => fetchListingSourceOnServer(SESSION, { fetchImpl: f }),
    method: "GET",
    url: `${TENANT_PATH}/sites/listing-source`,
  },
  {
    name: "PUT /sites/listing-source",
    call: (f) =>
      putListingSourceOnServer(
        SESSION,
        { schemaVersion: 1, revision: 2, sites: [{ siteId: "site-default", allowListing: true }] } as ListingSource,
        { fetchImpl: f },
      ),
    method: "PUT",
    url: `${TENANT_PATH}/sites/listing-source`,
    body: listingSourceContract,
  },
  {
    name: "GET /sites/manifest",
    call: (f) => fetchSiteManifestOnServer(SESSION, { fetchImpl: f }),
    method: "GET",
    url: `${TENANT_PATH}/sites/manifest`,
  },
  {
    name: "GET /sites/manifest?download=1",
    call: (f) => fetchSiteManifestOnServer(SESSION, { fetchImpl: f, download: true }),
    method: "GET",
    url: `${TENANT_PATH}/sites/manifest?download=1`,
  },
  {
    name: "GET /sites/:siteId/members",
    call: (f) => listSiteMembersOnServer(SESSION, "s-1", { fetchImpl: f }),
    method: "GET",
    url: `${TENANT_PATH}/sites/s-1/members`,
  },
  {
    name: "GET /sites/:siteId/members/:memberId/role",
    call: (f) => getSiteMemberRoleOnServer(SESSION, "s-1", "m 1", { fetchImpl: f }),
    method: "GET",
    url: `${TENANT_PATH}/sites/s-1/members/m%201/role`,
  },
  {
    name: "PUT /sites/:siteId/members/:memberId/role",
    call: (f) => putSiteMemberRoleOnServer(SESSION, "s-1", "m-1", "editor", 4, { fetchImpl: f }),
    method: "PUT",
    url: `${TENANT_PATH}/sites/s-1/members/m-1/role`,
    body: grantPutContract,
  },
  {
    name: "DELETE /sites/:siteId/members/:memberId/role (strong If-Match)",
    call: (f) => deleteSiteMemberRoleOnServer(SESSION, "s-1", "m-1", 4, { fetchImpl: f }),
    method: "DELETE",
    url: `${TENANT_PATH}/sites/s-1/members/m-1/role`,
    headers: { "If-Match": '"4"' },
  },
  {
    name: "S5b POST /sites/:siteId/releases",
    call: (f) => createSiteReleaseOnServer(SESSION, "s-1", 5, { fetchImpl: f }),
    method: "POST",
    url: `${TENANT_PATH}/sites/s-1/releases`,
    body: revisionBodyContract,
    headers: { "If-Match": '"5"' },
  },
  {
    name: "S5b POST /sites/:siteId/releases/:releaseId/restore",
    call: (f) => restoreSiteReleaseOnServer(SESSION, "s-1", "r-1", 5, { fetchImpl: f }),
    method: "POST",
    url: `${TENANT_PATH}/sites/s-1/releases/r-1/restore`,
    body: revisionBodyContract,
    headers: { "If-Match": '"5"' },
  },
];

describe("M2-S6b Slice 3: route, header and body parity (f60e191d)", () => {
  it.each(routeCases)("$name", async (c) => {
    const { calls, impl } = fakeFetch([{ body: {} }]);
    await c.call(impl);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe(c.method);
    expect(calls[0].url).toBe(c.url);
    expect(calls[0].headers.Authorization).toBe("Bearer tok-1");
    if (c.body) {
      expect(c.body.safeParse(calls[0].body).success).toBe(true);
    } else {
      expect(calls[0].body).toBeUndefined();
    }
    for (const [key, value] of Object.entries(c.headers ?? {})) {
      expect(calls[0].headers[key]).toBe(value);
    }
    const ifMatch = calls[0].headers["If-Match"];
    if (ifMatch !== undefined) expect(ifMatch).toMatch(IF_MATCH_CONTRACT);
  });

  it.each([
    { status: 409, code: "IDEMPOTENCY_KEY_CONFLICT" },
    { status: 422, code: "SLUG_DUPLICATE" },
    { status: 422, code: "SITE_LIMIT_EXCEEDED" },
    { status: 404, code: "SITE_NOT_FOUND" },
  ])("POST /sites surfaces $status $code as CloudApiError", async ({ status, code }) => {
    const { impl } = fakeFetch([errorReply(status, code)]);
    const err = await createSiteOnServer(SESSION, { name: "Tea" }, "k", { fetchImpl: impl }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(CloudApiError);
    expect(err).toMatchObject({ statusCode: status, code });
  });

  it.each([
    { status: 409, code: "VERSION_CONFLICT" },
    { status: 422, code: "VALIDATION_FAILED" },
  ])("PATCH /sites/:siteId preserves $status $code as CloudApiError", async ({ status, code }) => {
    const { impl } = fakeFetch([errorReply(status, code)]);
    const err = await patchSiteOnServer(SESSION, "s-1", { name: "x", expectedRevision: 2 }, {
      fetchImpl: impl,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CloudApiError);
    expect(err).toMatchObject({ statusCode: status, code, currentRevision: 7 });
  });

  it("refuses a blank Idempotency-Key, relist without confirm: true and a bad revision before any HTTP call", async () => {
    const { calls, impl } = fakeFetch([]);
    await expect(
      createSiteOnServer(SESSION, { name: "Tea" }, "  ", { fetchImpl: impl }),
    ).rejects.toMatchObject({ code: "MISSING_IDEMPOTENCY_KEY" });
    await expect(
      relistSiteOnServer(SESSION, "s-1", 2, { fetchImpl: impl, confirm: false as unknown as true }),
    ).rejects.toMatchObject({ code: "RELIST_CONFIRMATION_REQUIRED" });
    await expect(
      patchSiteOnServer(SESSION, "s-1", { expectedRevision: 0 }, { fetchImpl: impl }),
    ).rejects.toMatchObject({ code: "INVALID_REVISION" });
    await expect(
      deleteSiteMemberRoleOnServer(SESSION, "s-1", "m-1", 1.5, { fetchImpl: impl }),
    ).rejects.toMatchObject({ code: "INVALID_REVISION" });
    expect(calls).toHaveLength(0);
  });

  it("returns the exact manifest bytes and the parsed manifest", async () => {
    const bytes = '{"schemaVersion":1,"sites":[]}\n';
    const { impl } = fakeFetch([{ text: bytes }]);
    const out = await fetchSiteManifestOnServer(SESSION, { download: true, fetchImpl: impl });
    expect(out.bytes).toBe(bytes);
    expect(out.manifest).toEqual({ schemaVersion: 1, sites: [] });
  });

  it("accepts additive siteRoles from /auth/me and keeps legacy sessions valid", async () => {
    const { impl } = fakeFetch([
      {
        body: {
          user: SESSION.user,
          tenant: SESSION.tenant,
          role: "owner",
          permissions: [],
          siteRoles: [{ siteId: "site-default", permissions: ["workspace:read"] }],
        },
      },
    ]);
    const me = await fetchAuthMe(SESSION, { fetchImpl: impl });
    expect(me.siteRoles?.[0]?.siteId).toBe("site-default");
    expect(SESSION.siteRoles).toBeUndefined();
  });
});

describe("M2-S6b Slice 3: S5b A1 L158 action contract", () => {
  it("returns the updated siteRevision and release metadata", async () => {
    const { impl } = fakeFetch([
      { body: { siteRevision: 6, release: { id: "r-2", version: 2 } } },
      { body: { siteRevision: 7, release: { id: "r-3", version: 3 } } },
    ]);
    const saved = await createSiteReleaseOnServer(SESSION, "s-1", 5, { fetchImpl: impl });
    expect(saved.siteRevision).toBe(6);
    expect(saved.release.id).toBe("r-2");
    const restored = await restoreSiteReleaseOnServer(SESSION, "s-1", "r-1", 6, { fetchImpl: impl });
    expect(restored.siteRevision).toBe(7);
    expect(restored.release.version).toBe(3);
  });

  it("sends an explicit site AI target siteId and leaves legacy targets unchanged", async () => {
    const { calls, impl } = fakeFetch([{ body: { suggestion: {} } }, { body: { suggestion: {} } }]);
    await generateSuggestion(
      SESSION,
      { target: { kind: "site", field: "headline", siteId: "s-2" }, provider: "mock" },
      "",
      impl,
    );
    await generateSuggestion(SESSION, { target: { kind: "site", field: "headline" }, provider: "mock" }, "", impl);
    expect((calls[0].body as { target: unknown }).target).toEqual({
      kind: "site",
      field: "headline",
      siteId: "s-2",
    });
    expect((calls[1].body as { target: unknown }).target).toEqual({ kind: "site", field: "headline" });
    expect(suggestionTargetSiteId({ kind: "site", field: "cta" })).toBe("site-default");
    expect(suggestionTargetSiteId({ kind: "site", field: "cta", siteId: "s-2" })).toBe("s-2");
    expect(suggestionTargetSiteId({ kind: "product", productId: "p-1", field: "seoTitle" })).toBeUndefined();
  });

  it("normalizes readiness aliases to readiness:site:site-default and keeps sibling keys", () => {
    const fallback = { dedupeKey: "readiness:site:site-default", linkedSiteId: "site-default" };
    expect(normalizeReadinessKey("readiness")).toEqual(fallback);
    expect(normalizeReadinessKey("readiness:site")).toEqual(fallback);
    expect(normalizeReadinessKey("readiness:site:site-default")).toEqual(fallback);
    expect(normalizeReadinessKey("readiness:site:s-sib")).toEqual({
      dedupeKey: "readiness:site:s-sib",
      linkedSiteId: "s-sib",
    });
    expect(normalizeReadinessKey("readiness:site:")).toBeNull();
    expect(normalizeReadinessKey("stock:p-1")).toBeNull();
    expect(readinessKeyForSite()).toBe("readiness:site:site-default");
    expect(readinessKeyForSite("s-sib")).toBe("readiness:site:s-sib");
  });
});

const SIBLING_ID = "site-0";

function snapshot(id: string, extra: Record<string, unknown> = {}) {
  return { id, version: 1, createdAt: NOW, site: DRAFT, products: [], ...extra };
}

const defaultTask = {
  id: "t-default", title: "Default listing", source: "listing", state: "todo", priority: "high",
  dedupeKey: "listing:site:site-default", linkedSiteId: DEFAULT_SITE_ID,
};
const sharedTask = {
  id: "t-shared", title: "Stock", source: "stock", state: "todo", priority: "normal",
  dedupeKey: "stock-p-1", linkedProductId: "p-1",
};
const siblingTask = {
  id: "t-sib", title: "Sibling readiness", source: "readiness", state: "todo", priority: "high",
  dedupeKey: "readiness:site:" + SIBLING_ID,
};
const sharedRun = { id: "run-shared", workflowId: "stock", title: "Stock run", createdAt: NOW, createdTasks: 0 };
const siblingRun = {
  id: "run-sib", workflowId: "readiness", title: "Sibling run", createdAt: NOW, createdTasks: 0, siteId: SIBLING_ID,
};

function withRows(
  state: StudioState,
  rows: { releases?: unknown[]; tasks?: unknown[]; runs?: unknown[] },
): StudioState {
  return { ...state, ...rows } as unknown as StudioState;
}

function siblingHeavyState(): StudioState {
  return withRows(multiSiteState(), {
    releases: [
      snapshot("r-default", { siteId: DEFAULT_SITE_ID, productFlags: [] }),
      snapshot("r-sib", { siteId: SIBLING_ID }),
    ],
    tasks: [defaultTask, sharedTask, siblingTask],
    runs: [sharedRun, siblingRun],
  });
}

/** A caller that skips the required confirmation (runtime refusal check). */
const NO_CONFIRMATION = undefined as unknown as LocalSiteUploadConfirmation;

describe("M2-S6b Slice 3: unconfirmed upload refusal and legacy stripping (A1 L44, L93)", () => {
  const siblingCases: [string, () => StudioState][] = [
    ["multi-site fields", () => multiSiteState()],
    ["a sibling release on site-0", () => withRows(legacyState(), { releases: [snapshot("r-sib", { siteId: SIBLING_ID })] })],
    ["a sibling task", () => withRows(legacyState(), { tasks: [siblingTask] })],
    ["a sibling run", () => withRows(legacyState(), { runs: [siblingRun] })],
  ];

  it.each(siblingCases)("refuses an unconfirmed migration with %s before any HTTP call", async (_label, make) => {
    const state = make();
    expect(hasLocalMultiSiteData(state)).toBe(true);
    const { calls, impl } = fakeFetch([]);
    await expect(migrateLocalBackupToServer(SESSION, state, "", impl, NO_CONFIRMATION)).rejects.toMatchObject({
      code: "UPLOAD_NOT_CONFIRMED",
    });
    expect(calls).toHaveLength(0);
  });

  it("routes a confirmed migration through exactly one scoped PATCH with no sibling data", async () => {
    const { calls, impl } = fakeFetch([{ body: { siteRevision: 4 } }]);
    await migrateLocalBackupToServer(SESSION, siblingHeavyState(), "", impl, {
      destinationSiteId: "s-cloud",
      expectedRevision: 3,
      confirmed: true,
      localSiteId: "s-local",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("PATCH");
    expect(calls[0].url).toBe(TENANT_PATH + "/sites/s-cloud");
    const body = calls[0].body as Record<string, unknown>;
    expect("draft" in body).toBe(true);
    for (const key of Object.keys(body)) expect(["draft", "expectedRevision", "productFlags"]).toContain(key);
    const raw = calls[0].rawBody ?? "";
    for (const leak of [
      SIBLING_ID, "r-sib", "r-default", "t-sib", "t-shared", "run-sib", "run-shared",
      "s-other", "Other sibling headline", "listingSource", "siteMetadata", "siteRevision",
      "lifecycleStatus", "releases", "restoreBackup",
    ])
      expect(raw).not.toContain(leak);
    expect(calls.some((c) => c.url.includes("/migrate/import-backup"))).toBe(false);
  });

  it("refuses an invalid confirmation before any HTTP call", async () => {
    const { calls, impl } = fakeFetch([]);
    await expect(
      migrateLocalBackupToServer(SESSION, legacyState(), "", impl, {
        destinationSiteId: "s-cloud",
        expectedRevision: 0,
        confirmed: true,
      }),
    ).rejects.toBeInstanceOf(CloudApiError);
    expect(calls).toHaveLength(0);
  });

  // He Option B (framework L145/L179, A1 L93/L152): no v1 exemption.
  const uploadShapes: [string, () => StudioState, boolean][] = [
    ["pure v1 single-site", () => legacyState(), false],
    ["multi-site", () => siblingHeavyState(), true],
  ];
  const invalidConfirmations: [string, unknown][] = [
    ["a missing confirmation", undefined],
    ["a null confirmation", null],
    ["confirmed !== true", { destinationSiteId: DEFAULT_SITE_ID, expectedRevision: 1, confirmed: false }],
    ["a missing destinationSiteId", { expectedRevision: 1, confirmed: true }],
    ["a blank destinationSiteId", { destinationSiteId: "  ", expectedRevision: 1, confirmed: true }],
    ["a missing expectedRevision", { destinationSiteId: DEFAULT_SITE_ID, confirmed: true }],
    ["a zero expectedRevision", { destinationSiteId: DEFAULT_SITE_ID, expectedRevision: 0, confirmed: true }],
    ["a fractional expectedRevision", { destinationSiteId: DEFAULT_SITE_ID, expectedRevision: 1.5, confirmed: true }],
    ["a string expectedRevision", { destinationSiteId: DEFAULT_SITE_ID, expectedRevision: "1", confirmed: true }],
  ];

  describe.each(uploadShapes)("a %s state", (_shape, make, multi) => {
    it("is the expected shape", () => {
      const state = make();
      expect(hasLocalMultiSiteData(state)).toBe(multi);
      if (!multi) expect(stripLocalMultiSiteFields(state)).toBe(state);
    });

    it.each(invalidConfirmations)("refuses %s with zero HTTP fetches", async (_label, confirmation) => {
      const { calls, impl } = fakeFetch([]);
      await expect(
        migrateLocalBackupToServer(SESSION, make(), "", impl, confirmation as LocalSiteUploadConfirmation),
      ).rejects.toBeInstanceOf(CloudApiError);
      expect(calls).toHaveLength(0);
    });

    it("sends a valid confirmed upload as exactly one scoped PATCH with expectedRevision", async () => {
      const { calls, impl } = fakeFetch([{ body: { siteRevision: 4 } }]);
      await migrateLocalBackupToServer(SESSION, make(), "", impl, {
        destinationSiteId: DEFAULT_SITE_ID,
        expectedRevision: 3,
        confirmed: true,
      });
      expect(calls).toHaveLength(1);
      expect(calls[0].method).toBe("PATCH");
      expect(calls[0].url).toBe(`${TENANT_PATH}/sites/${DEFAULT_SITE_ID}`);
      expect((calls[0].body as { expectedRevision?: unknown }).expectedRevision).toBe(3);
      expect(calls.some((c) => c.method === "POST" || c.url.includes("/migrate/import-backup"))).toBe(false);
    });

    it("surfaces a stale-revision 409 VERSION_CONFLICT on a confirmed upload", async () => {
      const { calls, impl } = fakeFetch([errorReply(409, "VERSION_CONFLICT")]);
      const failure = migrateLocalBackupToServer(SESSION, make(), "", impl, {
        destinationSiteId: DEFAULT_SITE_ID,
        expectedRevision: 1,
        confirmed: true,
      });
      await expect(failure).rejects.toBeInstanceOf(CloudApiError);
      await expect(failure).rejects.toMatchObject({ statusCode: 409, code: "VERSION_CONFLICT" });
      expect(calls).toHaveLength(1);
      expect(calls[0].method).toBe("PATCH");
      expect(calls[0].url).toBe(`${TENANT_PATH}/sites/${DEFAULT_SITE_ID}`);
      expect(calls.some((c) => c.url.includes("/migrate/import-backup"))).toBe(false);
    });
  });

  it("pushWorkspace strips the four keys and sibling rows and keeps a pure legacy payload byte-identical", async () => {
    const legacy = legacyState();
    const local = siblingHeavyState();
    const { calls, impl } = fakeFetch([{ status: 500, body: {} }, { status: 500, body: {} }]);
    await pushWorkspace(SESSION, local, 3, undefined, "", impl).catch(() => undefined);
    await pushWorkspace(SESSION, legacy, 3, undefined, "", impl).catch(() => undefined);
    const pushed = (calls[0].body as { state: StudioState }).state;
    for (const key of ["listingSource", "siteMetadata", "sites", "restoreBackupsBySite"]) {
      expect(key in pushed).toBe(false);
      expect(key in local).toBe(true);
    }
    expect(pushed.site).toEqual(local.site);
    expect(pushed.releases.map((r) => r.id)).toEqual(["r-default"]);
    expect(pushed.releases[0]).not.toHaveProperty("productFlags");
    // Role 1 R3 item 4: listing:site:site-default is server-protected and stays local.
    expect(pushed.tasks.map((t) => t.id)).toEqual(["t-shared"]);
    expect(pushed.runs.map((r) => r.id)).toEqual(["run-shared"]);
    expect(calls[1].rawBody).toBe(
      JSON.stringify({ state: legacy, expectedRevision: 3, action: "workspace.v1.synced_from_ui" }),
    );
    expect(calls[0].headers["Idempotency-Key"]).toBeTruthy();
  });
});

describe("M2-S6b Slice 3: keyed create retries", () => {
  it("reuses one Idempotency-Key across retries and returns the original site once", async () => {
    const { calls, impl } = fakeFetch([
      new TypeError("network down"),
      errorReply(503, "UNAVAILABLE"),
      { status: 201, body: { site: { id: "s-9", name: "Tea", slug: "tea" }, siteRevision: 1 } },
    ]);
    const out = await createSiteWithRetry(SESSION, { name: "Tea" }, {
      fetchImpl: impl,
      idempotencyKey: "fixed-key",
    });
    expect(calls).toHaveLength(3);
    expect(calls.map((c) => c.headers["Idempotency-Key"])).toEqual(["fixed-key", "fixed-key", "fixed-key"]);
    expect(out.result.site?.id).toBe("s-9");
    expect(out.attempts).toBe(3);
    expect(out.idempotencyKey).toBe("fixed-key");
  });

  it("surfaces 409 IDEMPOTENCY_KEY_CONFLICT on a conflicting retry without another attempt", async () => {
    const { calls, impl } = fakeFetch([
      { status: 500, body: {} },
      errorReply(409, "IDEMPOTENCY_KEY_CONFLICT"),
    ]);
    await expect(createSiteWithRetry(SESSION, { name: "Tea" }, { fetchImpl: impl })).rejects.toMatchObject({
      statusCode: 409,
      code: "IDEMPOTENCY_KEY_CONFLICT",
    });
    expect(calls).toHaveLength(2);
    expect(calls[0].headers["Idempotency-Key"]).toBeTruthy();
    expect(calls[1].headers["Idempotency-Key"]).toBe(calls[0].headers["Idempotency-Key"]);
  });
});

describe("M2-S6b Slice 3: explicit local-to-cloud upload (M2 row 8, A1 L93)", () => {
  it.each([
    { label: "unconfirmed", confirmation: { destinationSiteId: "s-cloud", expectedRevision: 3, confirmed: false } },
    { label: "missing a destination", confirmation: { expectedRevision: 3, confirmed: true } },
    { label: "aimed at a blank destination", confirmation: { destinationSiteId: "  ", expectedRevision: 3, confirmed: true } },
    { label: "missing a revision", confirmation: { destinationSiteId: "s-cloud", confirmed: true } },
    { label: "at revision 0", confirmation: { destinationSiteId: "s-cloud", expectedRevision: 0, confirmed: true } },
    { label: "at a fractional revision", confirmation: { destinationSiteId: "s-cloud", expectedRevision: 1.5, confirmed: true } },
  ])("refuses an upload $label with zero HTTP calls", async ({ confirmation }) => {
    const { calls, impl } = fakeFetch([]);
    await expect(
      uploadLocalSiteToCloud(SESSION, multiSiteState(), confirmation as unknown as LocalSiteUploadConfirmation, {
        fetchImpl: impl,
      }),
    ).rejects.toBeInstanceOf(CloudApiError);
    expect(calls).toHaveLength(0);
  });

  it("sends only the selected draft, pruned productFlags and expectedRevision", async () => {
    const { calls, impl } = fakeFetch([{ body: { siteRevision: 4 } }]);
    await uploadLocalSiteToCloud(
      SESSION,
      multiSiteState(),
      { destinationSiteId: "s-cloud", expectedRevision: 3, confirmed: true, localSiteId: "s-local" },
      { fetchImpl: impl },
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("PATCH");
    expect(calls[0].url).toBe(`${TENANT_PATH}/sites/s-cloud`);
    const body = calls[0].body as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["draft", "expectedRevision", "productFlags"]);
    expect(body.expectedRevision).toBe(3);
    expect((body.draft as { headline: string }).headline).toBe("Sibling headline");
    expect(body.productFlags).toEqual([{ productId: "p-1", publicationState: "published", featured: true }]);
    expect(patchSiteContract.safeParse(body).success).toBe(true);
    for (const excluded of [
      "listingSource",
      "siteMetadata",
      "sites",
      "siteRoles",
      "grants",
      "listing",
      "allowListing",
      "restoreBackupsBySite",
      "Default headline",
      "Other sibling headline",
    ]) {
      expect(calls[0].rawBody).not.toContain(`"${excluded}"`);
    }
  });

  it("uploads the default local site only when it is the selected one", async () => {
    const { calls, impl } = fakeFetch([{ body: { siteRevision: 2 } }]);
    await uploadLocalSiteToCloud(
      SESSION,
      multiSiteState(),
      { destinationSiteId: "s-cloud", expectedRevision: 1, confirmed: true },
      { fetchImpl: impl },
    );
    const body = calls[0].body as { draft: { headline: string }; productFlags?: unknown };
    expect(body.draft.headline).toBe("Default headline");
    expect(body.productFlags).toBeUndefined();
  });
});

describe("M2-S6b Slice 3: 409 VERSION_CONFLICT reload-then-reapply", () => {
  const reloaded = {
    site: { id: "s-1", name: "Server", slug: "server" },
    draft: DRAFT,
    blockers: [],
    canRelist: false,
    siteRevision: 9,
    effectiveProductIds: [],
    capabilities: {},
    releases: [],
    productFlags: [],
  };
  const edits = () => ({ name: "Tea Room", draft: { ...DRAFT, headline: "Local edit" } });

  it("retains the local edits, reloads the fresh siteRevision and reapplies them", async () => {
    const pending = edits();
    const snapshot = JSON.stringify(pending);
    const { calls, impl } = fakeFetch([
      errorReply(409, "VERSION_CONFLICT"),
      { body: reloaded },
      { body: { siteRevision: 10 } },
    ]);
    const out = await patchSiteWithConflictRetention(SESSION, "s-1", pending, 8, {
      fetchImpl: impl,
      reapply: true,
    });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      `PATCH ${TENANT_PATH}/sites/s-1`,
      `GET ${TENANT_PATH}/sites/s-1`,
      `PATCH ${TENANT_PATH}/sites/s-1`,
    ]);
    expect((calls[0].body as { expectedRevision: number }).expectedRevision).toBe(8);
    expect(calls[2].body).toEqual({ ...edits(), expectedRevision: 9 });
    expect(JSON.stringify(pending)).toBe(snapshot);
    expect(out.status).toBe("reapplied");
    if (out.status !== "reapplied") return;
    expect(out.retainedEdits).toEqual(edits());
    expect(out.reloaded.siteRevision).toBe(9);
    expect(out.result.siteRevision).toBe(10);
  });

  it("hands back the retained edits and the reloaded site when reapply is not confirmed", async () => {
    const { calls, impl } = fakeFetch([errorReply(409, "VERSION_CONFLICT"), { body: reloaded }]);
    const out = await patchSiteWithConflictRetention(SESSION, "s-1", edits(), 8, { fetchImpl: impl });
    expect(calls).toHaveLength(2);
    expect(out.status).toBe("conflict");
    if (out.status !== "conflict") return;
    expect(out.retainedEdits).toEqual(edits());
    expect(out.reloaded.siteRevision).toBe(9);
    expect(out.error.code).toBe("VERSION_CONFLICT");
  });

  it("does not reload on errors other than 409 VERSION_CONFLICT", async () => {
    const { calls, impl } = fakeFetch([errorReply(422, "VALIDATION_FAILED")]);
    await expect(
      patchSiteWithConflictRetention(SESSION, "s-1", edits(), 8, { fetchImpl: impl, reapply: true }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(calls).toHaveLength(1);
  });
});

describe("M2-S6b Slice 3: late responses are dropped (cloudRequestGuard)", () => {
  const scope = { accountId: "u-1", tenantId: "t-1", siteId: "s-1" };
  type SwitchCtx = { guard: CloudRequestGuard; fence: SiteRequestFence };
  const switches: Array<{ switchName: string; act: (ctx: SwitchCtx) => void }> = [
    { switchName: "an account change", act: ({ fence }) => fence.noteScope({ ...scope, accountId: "u-2" }) },
    {
      switchName: "a tenant change",
      act: ({ guard, fence }) => {
        guard.noteSession({ token: "tok-1", tenant: { id: "t-2" } });
        fence.noteScope({ ...scope, tenantId: "t-2" });
      },
    },
    { switchName: "a site switch", act: ({ fence }) => fence.noteScope({ ...scope, siteId: "s-2" }) },
    {
      switchName: "sign-out",
      act: ({ guard, fence }) => {
        guard.noteSession(null);
        fence.noteScope(null);
      },
    },
  ];
  const requests: Array<{ requestName: string; run: (impl: typeof fetch) => Promise<unknown> }> = [
    { requestName: "site detail", run: (impl) => fetchSiteDetail(SESSION, "s-1", { fetchImpl: impl }) },
    {
      requestName: "site save",
      run: (impl) => patchSiteOnServer(SESSION, "s-1", { name: "x", expectedRevision: 2 }, { fetchImpl: impl }),
    },
    { requestName: "manifest", run: (impl) => fetchSiteManifestOnServer(SESSION, { fetchImpl: impl }) },
  ];
  const cases = switches.flatMap((s) => requests.map((r) => ({ ...s, ...r })));

  it.each(cases)("drops a late success and a late error after $switchName ($requestName)", async ({ act, run }) => {
    for (const reply of [{ body: { siteRevision: 3 } }, errorReply(500, "LATE_FAILURE")]) {
      const guard = new CloudRequestGuard({ token: "tok-1", tenant: { id: "t-1" } });
      const fence = new SiteRequestFence(guard, scope);
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const { calls, impl } = fakeFetch([reply]);
      const slow = (async (input: string | URL | Request, init?: RequestInit) => {
        await gate;
        return impl(input, init);
      }) as typeof fetch;
      const pending = runFencedResult(() => run(slow), fence);
      act({ guard, fence });
      release();
      await expect(pending).resolves.toEqual({ status: "discarded" });
      expect(calls).toHaveLength(1);
    }
  });

  it("applies a current response and rethrows a current error", async () => {
    const guard = new CloudRequestGuard({ token: "tok-1", tenant: { id: "t-1" } });
    const fence = new SiteRequestFence(guard, scope);
    const ok = fakeFetch([{ body: { siteRevision: 3 } }]);
    await expect(
      runFencedResult(() => fetchSiteDetail(SESSION, "s-1", { fetchImpl: ok.impl }), fence),
    ).resolves.toEqual({ status: "applied", value: { siteRevision: 3 } });
    const bad = fakeFetch([errorReply(409, "VERSION_CONFLICT")]);
    await expect(
      runFencedResult(
        () => patchSiteOnServer(SESSION, "s-1", { expectedRevision: 2 }, { fetchImpl: bad.impl }),
        fence,
      ),
    ).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
  });
});

describe("M2-S6b Round 3a: Role 1 R2 items 2-4 (ownership fields, run taskIds, in-memory reconcile)", () => {
  const mods = async () => ({
    ...(await import("./store")),
    ...(await import("./backup")),
    ...(await import("./releaseHistory")),
    ...(await import("./seed")),
    ...(await import("./model")),
  });
  const must = <T,>(value: T | undefined | null): T => {
    if (value === undefined || value === null) throw new Error("missing");
    return value;
  };
  const memoryWindow = () => {
    const mem = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => void mem.set(k, v),
        removeItem: (k: string) => void mem.delete(k),
      },
    });
    return mem;
  };
  const LISTING_KEY = `listing:site:${DEFAULT_SITE_ID}`;
  const openListing = (s: StudioState) =>
    s.tasks.filter((t) => t.dedupeKey === LISTING_KEY && t.state !== "done");
  const readinessTasks = (s: StudioState) =>
    s.tasks.filter((t) => t.dedupeKey?.startsWith("readiness:"));
  async function pushedState(state: StudioState): Promise<StudioState> {
    const { calls, impl } = fakeFetch([{ status: 500, body: {} }]);
    await pushWorkspace(SESSION, state, 3, undefined, "", impl).catch(() => undefined);
    expect(calls).toHaveLength(1);
    return (calls[0].body as { state: StudioState }).state;
  }

  const ownRun = { id: "run-own", workflowId: "readiness", title: "Readiness", createdAt: NOW, createdTasks: 0 };
  const ownTask = { id: "t-own", title: "Own", source: "test", state: "todo" as const, priority: "normal" as const };
  const ownershipCases: { label: string; rows: Parameters<typeof withRows>[1]; kind: "runs" | "tasks"; id: string; field: string }[] = [
    { label: "run siteId", rows: { runs: [{ ...ownRun, siteId: SIBLING_ID }] }, kind: "runs", id: "run-own", field: "siteId" },
    { label: "run linkedSiteId", rows: { runs: [{ ...ownRun, linkedSiteId: SIBLING_ID }] }, kind: "runs", id: "run-own", field: "linkedSiteId" },
    { label: "run dedupeKey", rows: { runs: [{ ...ownRun, dedupeKey: `readiness:site:${SIBLING_ID}` }] }, kind: "runs", id: "run-own", field: "dedupeKey" },
    { label: "task siteId", rows: { tasks: [{ ...ownTask, siteId: SIBLING_ID }] }, kind: "tasks", id: "t-own", field: "siteId" },
  ];

  it.each(ownershipCases)("item 2: a lone $label survives parseBackup and save/load and still gates the upload", async (c) => {
    const m = await mods();
    const state = withRows(legacyState(), c.rows);
    const field = (s: StudioState) =>
      (must((s[c.kind] as { id: string }[]).find((r) => r.id === c.id)) as Record<string, unknown>)[c.field];
    expect(field(state)).toBeDefined();
    const parsed = m.parseBackup(JSON.stringify(state));
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(field(parsed.state)).toBe(field(state));
    expect(hasLocalMultiSiteData(parsed.state)).toBe(true);
    memoryWindow();
    try {
      m.saveState(parsed.state, LATER);
      const loaded = m.loadState();
      expect(field(loaded)).toBe(field(state));
      expect(hasLocalMultiSiteData(loaded)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
    const { calls, impl } = fakeFetch([]);
    await expect(migrateLocalBackupToServer(SESSION, parsed.state, "", impl, NO_CONFIRMATION)).rejects.toMatchObject({
      code: "UPLOAD_NOT_CONFIRMED",
    });
    expect(calls).toHaveLength(0);
    const pushed = await pushedState(parsed.state);
    expect((pushed[c.kind] as { id: string }[]).some((r) => r.id === c.id)).toBe(false);
  });

  it("item 2: a pure legacy v1 payload without ownership fields round-trips byte-for-byte", async () => {
    const m = await mods();
    const canon = JSON.stringify(stateSchema.parse(legacyState()));
    const parsed = m.parseBackup(canon);
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(JSON.stringify(parsed.state)).toBe(canon);
    for (const run of parsed.state.runs)
      for (const key of ["siteId", "linkedSiteId", "dedupeKey"]) expect(key in run).toBe(false);
    for (const task of parsed.state.tasks) expect("siteId" in task).toBe(false);
    memoryWindow();
    try {
      m.saveState(parsed.state, LATER);
      expect(m.loadState()).toEqual(parsed.state);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  async function readinessRun(defaultReady: boolean, siblingReady: boolean) {
    const m = await mods();
    const seed = m.createSeed();
    const products = seed.products.map((p) => ({ ...p, status: "ready" as const }));
    const ready = { ...seed.site, generated: true, productIds: products.slice(0, 2).map((p) => p.id) };
    const unready = { ...ready, generated: false };
    const base = stateSchema.parse({
      ...seed,
      products,
      releases: [],
      restoreBackup: undefined,
      tasks: [],
      runs: [],
      site: defaultReady ? ready : unready,
      workflows: seed.workflows.map((w) => (w.id === "readiness" ? { ...w, enabled: true } : w)),
    }) as StudioState;
    const created = m.createLocalSite(base, { id: SIBLING_ID, slug: "s-0", draft: siblingReady ? ready : unready }, NOW);
    if (!created.ok) throw new Error(created.code);
    const ran = m.runWorkflow(created.state, "readiness");
    return { ran, run: must(ran.runs[0]) };
  }

  it("item 3: a sibling-only readiness run is dropped with its sibling task, tagged or not", async () => {
    const { ran, run } = await readinessRun(true, false);
    expect(run.taskIds).toHaveLength(1);
    expect(run.linkedSiteId).toBe(SIBLING_ID);
    const siblingTaskId = must(run.taskIds?.[0]);
    const untagged = { ...ran, runs: ran.runs.map((r) => (r.id === run.id ? { ...r, linkedSiteId: undefined } : r)) };
    expect(hasLocalMultiSiteData({ ...untagged, tasks: untagged.tasks.filter((t) => t.id !== siblingTaskId) })).toBe(true);
    for (const state of [ran, untagged]) {
      const out = await pushedState(state);
      expect(readinessTasks(out)).toEqual([]);
      expect(out.runs).toEqual([]);
      expect(JSON.stringify(out)).not.toContain(siblingTaskId);
    }
  });

  it("item 3 (R3): a mixed readiness run is omitted whole while its default task stays", async () => {
    const { ran, run } = await readinessRun(false, false);
    expect(run.taskIds).toHaveLength(2);
    expect(run.scannedCount).toBe(2);
    expect(run.linkedSiteId).toBeUndefined();
    const defaultTask = must(ran.tasks.find((t) => t.dedupeKey === `readiness:site:${DEFAULT_SITE_ID}`));
    const out = await pushedState(ran);
    expect(readinessTasks(out).map((t) => t.id)).toEqual([defaultTask.id]);
    expect(out.runs).toEqual([]);
    expect(JSON.stringify(out)).not.toContain(SIBLING_ID);
  });

  it("item 3: a default-only readiness run keeps its task with no sibling count", async () => {
    const { ran, run } = await readinessRun(false, true);
    expect(run.taskIds).toHaveLength(1);
    expect(run.scannedCount).toBe(2);
    const out = await pushedState(ran);
    expect(readinessTasks(out).map((t) => t.id)).toEqual(run.taskIds);
    expect(out.runs).toHaveLength(1);
    expect(out.runs[0]).toMatchObject({ id: run.id, taskIds: run.taskIds, createdTasks: 1, scannedCount: 1 });
    expect(out.runs[0]).not.toHaveProperty("linkedSiteId");
  });

  it("item 4: edit, approve and event runs return the reconciled OQ-4=B hold in memory and in storage", async () => {
    const m = await mods();
    const seed = m.createSeed();
    const products = seed.products.map((p) => ({ ...p, status: "ready" as const }));
    const pid = must(products.find((p) => p.description.trim() && p.seoTitle.trim())).id;
    const legacy = stateSchema.parse({
      ...seed,
      products,
      releases: [],
      restoreBackup: undefined,
      site: { ...seed.site, generated: true, productIds: [pid] },
    }) as StudioState;
    const s0 = m.reconcileLocalSites(legacy, NOW);
    const listed = m.reconcileLocalSites(m.createSiteRelease(s0, DEFAULT_SITE_ID).state, NOW);
    expect(must(m.findSiteMetadata(listed)).listing.state).toBe("listed");
    const product = must(listed.products.find((p) => p.id === pid));
    memoryWindow();
    try {
      const input = { ...product, stock: product.stock + 1 } as unknown as Parameters<typeof m.updateProduct>[2];
      let s = m.updateProduct(listed, pid, input, LATER);
      expect(must(s.products.find((p) => p.id === pid)).status).toBe("review");
      const hold = { state: "delisted", source: "auto", reason: "NO_READY_PRODUCT" };
      expect(must(m.findSiteMetadata(s)).listing).toMatchObject(hold);
      s = m.runEventDrivenWorkflows(s, LATER);
      expect(must(m.findSiteMetadata(s)).listing).toMatchObject(hold);
      expect(openListing(s)).toHaveLength(1);
      m.saveState(s, LATER);
      expect(must(m.findSiteMetadata(m.loadState())).listing).toMatchObject(hold);
      // Approve straight from memory: no reload and no tick.
      s = m.approveProduct(s, pid, LATER);
      const relist = { state: "delisted", source: "auto", reason: "RELIST_REQUIRED" };
      expect(must(m.findSiteMetadata(s)).listing).toMatchObject(relist);
      s = m.runEventDrivenWorkflows(s, LATER);
      expect(must(m.findSiteMetadata(s)).listing).toMatchObject(relist);
      expect(openListing(s)).toHaveLength(1);
      m.saveState(s, LATER);
      const stored = m.loadState();
      expect(must(m.findSiteMetadata(stored)).listing).toMatchObject(relist);
      expect(openListing(stored)).toHaveLength(1);
      const relisted = m.relistLocalSite(
        s,
        DEFAULT_SITE_ID,
        { expectedRevision: must(m.findSiteMetadata(s)).siteRevision, confirm: true },
        LATER,
      );
      if (!relisted.ok) throw new Error(relisted.code);
      expect(must(m.findSiteMetadata(relisted.state)).listing.state).toBe("listed");
      expect(openListing(relisted.state)).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("item 4: pure legacy edit, approve and event runs gain no site metadata", async () => {
    const m = await mods();
    const legacy = legacyState();
    const product = must(legacy.products.find((p) => p.description.trim() && p.seoTitle.trim()));
    const input = { ...product } as unknown as Parameters<typeof m.updateProduct>[2];
    const edited = m.updateProduct(legacy, product.id, input, LATER);
    const approved = m.approveProduct(edited, product.id, LATER);
    const evented = m.runEventDrivenWorkflows(approved, LATER);
    for (const s of [edited, approved, evented]) {
      expect(s.siteMetadata).toBeUndefined();
      expect(s.listingSource).toBeUndefined();
      expect(JSON.stringify(s)).not.toContain("siteMetadata");
    }
  });

  // ---- Round 4: Role 1 Round 3 items 1-4 ----

  const DENIED = { statusCode: 403, code: "PERMISSION_DENIED" };
  type ServerRows = { tasks: { id: string }[]; runs: { id: string }[] };
  type LegacyRowsFn = (current: unknown, visible: Set<string>, next?: unknown) => ServerRows;
  // Vite's fs.allow keeps server/src out of the app test root, and tsc -b keeps
  // app/src as its root, so the server guard (permissions.ts:90-121, legacyRows)
  // is mirrored line for line below and GUARD_LINES pins it to the live source.
  const SERVER_PERMISSIONS = "../../../server/src/modules/workspace/permissions.ts";
  const GUARD_LINES = [
    'const keySite = /^(?:readiness|listing):site:(.+)$/.exec(row.dedupeKey ?? "")?.[1];',
    "return [row.siteId,row.linkedSiteId, keySite, ...(row.taskIds ?? []).flatMap(id => tasks.get(id) ?? [])]",
    '.filter((id): id is string => !!id && id !== "site-default");',
    "const tasks = new Map(current.tasks.map(t => [t.id, scopeOf(t, new Map())]));",
    'const protectedRow = (row: T) => scopeOf(row, tasks).length > 0 || row.dedupeKey?.startsWith("listing:site:");',
    "const protectedRows = new Map(stored.filter(protectedRow).map(row => [row.id, row]));",
    "const readable = (row: T) => scopeOf(row, tasks).every(id => visible.has(id));",
    "if (!supplied) return stored.filter(readable);",
    "if (seen.has(row.id) || (original ? !readable(original) || !isDeepStrictEqual(original, row) : protectedRow(row))) refuse();",
    "const editable = supplied.filter(row => !protectedRows.has(row.id));",
    "return stored.flatMap(row => protectedRows.has(row.id) ? [row] : i < editable.length ? [editable[i++]] : [])",
    ".concat(editable.slice(i));",
    'if (next && [...next.releases, ...(next.restoreBackup ? [next.restoreBackup] : [])].some(r => r.siteId && r.siteId !== "site-default")) refuse();',
    "return { ...state, tasks: rows(current.tasks, next?.tasks), runs: rows(current.runs, next?.runs) };",
  ];
  type LinkedRow = { id: string; linkedSiteId?: string; siteId?: string; dedupeKey?: string; taskIds?: string[] };
  type GuardState = { tasks: LinkedRow[]; runs: LinkedRow[]; releases: { siteId?: string }[]; restoreBackup?: { siteId?: string } };
  const serverLegacyRows = async (): Promise<LegacyRowsFn> => {
    const source = await readSource(SERVER_PERMISSIONS);
    for (const line of GUARD_LINES) expect(source).toContain(line);
    const NODE_UTIL = "node:util";
    const { isDeepStrictEqual } = (await import(/* @vite-ignore */ NODE_UTIL)) as {
      isDeepStrictEqual(a: unknown, b: unknown): boolean;
    };
    const refuse = () => {
      throw Object.assign(new Error("Scoped records are read-only"), DENIED);
    };
    function scopeOf(row: LinkedRow, tasks: Map<string, string[]>): string[] {
      const keySite = /^(?:readiness|listing):site:(.+)$/.exec(row.dedupeKey ?? "")?.[1];
      return [row.siteId,row.linkedSiteId, keySite, ...(row.taskIds ?? []).flatMap(id => tasks.get(id) ?? [])]
        .filter((id): id is string => !!id && id !== "site-default");
    }
    return (currentIn, visible, nextIn) => {
      const current = currentIn as GuardState;
      const next = nextIn as GuardState | undefined;
      const tasks = new Map(current.tasks.map(t => [t.id, scopeOf(t, new Map())]));
      function rows<T extends LinkedRow>(stored: T[], supplied?: T[]): T[] {
        const protectedRow = (row: T) => scopeOf(row, tasks).length > 0 || row.dedupeKey?.startsWith("listing:site:");
        const protectedRows = new Map(stored.filter(protectedRow).map(row => [row.id, row]));
        const readable = (row: T) => scopeOf(row, tasks).every(id => visible.has(id));
        if (!supplied) return stored.filter(readable);
        const seen = new Set<string>();
        for (const row of supplied) {
          const original = protectedRows.get(row.id);
          if (seen.has(row.id) || (original ? !readable(original) || !isDeepStrictEqual(original, row) : protectedRow(row))) refuse();
          seen.add(row.id);
        }
        const editable = supplied.filter(row => !protectedRows.has(row.id));
        let i = 0;
        return stored.flatMap(row => protectedRows.has(row.id) ? [row] : i < editable.length ? [editable[i++]] : [])
          .concat(editable.slice(i));
      }
      const state = next ?? current;
      if (next && [...next.releases, ...(next.restoreBackup ? [next.restoreBackup] : [])].some(r => r.siteId && r.siteId !== "site-default")) refuse();
      return { ...state, tasks: rows(current.tasks, next?.tasks), runs: rows(current.runs, next?.runs) };
    };
  };
  const NODE_FS = "node:fs";
  const readSource = async (rel: string) =>
    ((await import(/* @vite-ignore */ NODE_FS)) as { readFileSync(path: URL, encoding: "utf8"): string }).readFileSync(
      new URL(rel, import.meta.url),
      "utf8",
    );
  const refusal = (fn: () => unknown): unknown => {
    try {
      fn();
    } catch (err) {
      return err;
    }
    return undefined;
  };

  async function twoSiteReadiness(defaultReady: boolean, siblingReady: boolean) {
    const m = await mods();
    const seed = m.createSeed();
    const products = seed.products.map((p) => ({ ...p, status: "ready" as const }));
    const ready = { ...seed.site, generated: true, productIds: products.slice(0, 2).map((p) => p.id) };
    const unready = { ...ready, generated: false };
    const base = stateSchema.parse({
      ...seed,
      products,
      releases: [],
      restoreBackup: undefined,
      tasks: [],
      runs: [],
      site: defaultReady ? ready : unready,
      workflows: seed.workflows.map((w) => (w.id === "readiness" ? { ...w, enabled: true } : w)),
    }) as StudioState;
    const created = m.createLocalSite(base, { id: SIBLING_ID, slug: "s-0", draft: siblingReady ? ready : unready }, NOW);
    if (!created.ok) throw new Error(created.code);
    return { m, state: created.state, unready, base };
  }

  /** Replays handleMigratePush (cloudFeatures.tsx) step for step with spied callbacks. */
  async function replayMigratePush(local: StudioState, replies: Parameters<typeof fakeFetch>[0], approve: boolean, server: StudioState) {
    const { calls, impl } = fakeFetch(replies);
    const spy = {
      onSessionChange: vi.fn(),
      onServerSnapshot: vi.fn(),
      onApplyServerState: vi.fn(),
      onToast: vi.fn(),
      setErrorBanner: vi.fn(),
      refreshTenantResources: vi.fn(),
      fetchWorkspace: vi.fn(async () => ({ state: server, revision: 9 })),
    };
    try {
      const detail = await fetchSiteDetail(SESSION, DEFAULT_SITE_ID, { fetchImpl: impl });
      if (!approve) return { calls, spy };
      const uploaded = await migrateLocalBackupToServer(SESSION, local, undefined, impl, {
        destinationSiteId: DEFAULT_SITE_ID,
        expectedRevision: detail.siteRevision,
        confirmed: true,
      });
      const res = await spy.fetchWorkspace();
      const nextSession = { ...SESSION, revision: res.revision };
      spy.onSessionChange(nextSession);
      spy.onServerSnapshot(res.state);
      await spy.refreshTenantResources(nextSession);
      spy.onToast(`已将本地站点数据上传到云端站点 ${DEFAULT_SITE_ID}（站点版本 r${uploaded.siteRevision}）`);
    } catch (err) {
      spy.setErrorBanner(err instanceof CloudApiError && err.code === "VERSION_CONFLICT" ? "VERSION_CONFLICT" : "other");
    }
    return { calls, spy };
  }

  it("R3 item 1: a confirmed site upload refreshes session and snapshot but never overwrites local data", async () => {
    const source = await readSource("../cloudFeatures.tsx");
    const start = source.indexOf("const handleMigratePush");
    const handler = source.slice(start, source.indexOf("const handlePullFromServer", start));
    expect(start).toBeGreaterThan(0);
    expect(handler).not.toContain("onApplyServerState");
    expect(handler).toContain("const uploaded = await migrateLocalBackupToServer(");
    expect(handler).toMatch(/onSessionChange\(nextSession\);\s*onServerSnapshot\(res\.state\);/);
    expect(handler).toContain("r${uploaded.siteRevision}");
    expect(handler).toContain("if (!approved) return;");
    expect(handler).toContain("isVersionConflict(err)");

    const m = await mods();
    const mem = memoryWindow();
    try {
      const { state } = await twoSiteReadiness(true, true);
      const local = m.reconcileLocalSites(
        { ...state, products: state.products.map((p, i) => (i === 0 ? { ...p, description: "local-only catalog edit" } : p)) },
        NOW,
      );
      m.saveState(local, LATER);
      const storedBefore = JSON.stringify([...mem.entries()]);
      const loadedBefore = m.loadState();
      expect(loadedBefore.siteMetadata).toBeDefined();
      expect(JSON.stringify(loadedBefore.sites)).toContain(SIBLING_ID);
      const server = legacyState();
      expect(server.products).not.toEqual(loadedBefore.products);

      const ok = await replayMigratePush(loadedBefore, [{ body: { siteRevision: 4 } }, { body: { siteRevision: 5 } }], true, server);
      expect(ok.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
      expect(ok.spy.onSessionChange).toHaveBeenCalledWith({ ...SESSION, revision: 9 });
      expect(ok.spy.onServerSnapshot).toHaveBeenCalledWith(server);
      expect(ok.spy.onApplyServerState).not.toHaveBeenCalled();
      expect(ok.spy.onToast).toHaveBeenCalledTimes(1);
      expect(ok.spy.onToast.mock.calls[0][0]).toContain(`${DEFAULT_SITE_ID}（站点版本 r5）`);
      expect(JSON.stringify([...mem.entries()])).toBe(storedBefore);
      expect(m.loadState()).toEqual(loadedBefore);

      const declined = await replayMigratePush(loadedBefore, [{ body: { siteRevision: 4 } }], false, server);
      expect(declined.calls).toHaveLength(1);
      expect(declined.calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
      expect(declined.spy.onSessionChange).not.toHaveBeenCalled();

      const conflict = await replayMigratePush(
        loadedBefore,
        [{ body: { siteRevision: 4 } }, errorReply(409, "VERSION_CONFLICT")],
        true,
        server,
      );
      expect(conflict.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
      expect(conflict.spy.setErrorBanner).toHaveBeenCalledWith("VERSION_CONFLICT");
      for (const fn of [conflict.spy.onSessionChange, conflict.spy.onServerSnapshot, conflict.spy.onApplyServerState, conflict.spy.onToast]) {
        expect(fn).not.toHaveBeenCalled();
      }
      expect(JSON.stringify([...mem.entries()])).toBe(storedBefore);
      expect(m.loadState()).toEqual(loadedBefore);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("R3 item 2a: a repeated sibling-only dedupe is tagged and never pushed as a default dedupe", async () => {
    const { m, state } = await twoSiteReadiness(true, false);
    const second = m.runWorkflow(m.runWorkflow(state, "readiness"), "readiness");
    const run2 = must(second.runs[0]);
    expect(run2).toMatchObject({ createdTasks: 0, dedupedCount: 1, scannedCount: 2, linkedSiteId: SIBLING_ID });
    const out = await pushedState(second);
    expect(out.runs).toEqual([]);
    // A legacy untagged copy has no default provenance: its counts are left out.
    const untagged = { ...second, runs: second.runs.map((r) => (r.id === run2.id ? { ...r, linkedSiteId: undefined } : r)) };
    const outUntagged = await pushedState(untagged);
    expect(outUntagged.runs.map((r) => r.id)).toEqual([run2.id]);
    expect(outUntagged.runs[0]).not.toHaveProperty("dedupedCount");
    expect(outUntagged.runs[0]).not.toHaveProperty("scannedCount");
    for (const o of [out, outUntagged]) expect(JSON.stringify(o.runs)).not.toContain('"dedupedCount":1');
  });

  it("R3 item 2b: a default create plus a sibling dedupe pushes scannedCount 1, createdTasks 1, dedupedCount 0", async () => {
    const { m, state, unready } = await twoSiteReadiness(true, false);
    const first = m.runWorkflow(state, "readiness");
    const second = m.runWorkflow({ ...first, site: unready }, "readiness");
    const run2 = must(second.runs[0]);
    expect(run2).toMatchObject({ createdTasks: 1, dedupedCount: 1, scannedCount: 2 });
    expect(run2.linkedSiteId).toBeUndefined();
    const out = await pushedState(second);
    expect(out.runs).toHaveLength(1);
    expect(out.runs[0]).toMatchObject({ id: run2.id, scannedCount: 1, createdTasks: 1, dedupedCount: 0 });
    expect(JSON.stringify(out.runs)).not.toContain('"dedupedCount":1');
  });

  it("R3 item 2c: a genuine default dedupe keeps scannedCount 1 and dedupedCount 1", async () => {
    const { m, state } = await twoSiteReadiness(false, true);
    const second = m.runWorkflow(m.runWorkflow(state, "readiness"), "readiness");
    const run2 = must(second.runs[0]);
    const run1 = must(second.runs[1]);
    expect(run2).toMatchObject({ createdTasks: 0, dedupedCount: 1, scannedCount: 2 });
    expect(run2.linkedSiteId).toBeUndefined();
    const out = await pushedState(second);
    expect(out.runs.map((r) => r.id)).toEqual([run2.id, run1.id]);
    expect(out.runs[0]).toMatchObject({ scannedCount: 1, dedupedCount: 1, createdTasks: 0 });
    expect(out.runs[1]).toMatchObject({ scannedCount: 1, dedupedCount: 0, createdTasks: 1 });
  });

  const DEFAULT_READINESS_KEY = `readiness:site:${DEFAULT_SITE_ID}`;
  const runById = (s: StudioState, id: string) => must(s.runs.find((r) => r.id === id));
  const saveReload = (m: Awaited<ReturnType<typeof mods>>, s: StudioState): StudioState => {
    m.saveState(s, LATER);
    return m.loadState();
  };

  it("R4 item 2 case 1: a historical untagged sibling dedupe keeps no counts after a later default task", async () => {
    const legacyRows = await serverLegacyRows();
    const sites = new Set([DEFAULT_SITE_ID, SIBLING_ID]);
    memoryWindow();
    try {
      const { m, state, unready } = await twoSiteReadiness(true, false);
      const scanned = m.runWorkflow(m.runWorkflow(state, "readiness"), "readiness");
      const historicalId = must(scanned.runs[0]).id;
      // The base workflow saved this sibling-only dedupe untagged and without scan-time evidence.
      const untagged = {
        ...scanned,
        runs: scanned.runs.map((r) => (r.id === historicalId ? { ...r, linkedSiteId: undefined } : r)),
      };
      const loaded = saveReload(m, untagged);
      const historical = runById(loaded, historicalId);
      expect(historical).toMatchObject({ scannedCount: 2, createdTasks: 0, dedupedCount: 1, taskIds: [] });
      expect(historical.linkedSiteId).toBeUndefined();
      expect(historical.dedupeKey).toBeUndefined();
      const put1 = await pushedState(loaded);
      expect(runById(put1, historicalId)).not.toHaveProperty("scannedCount");
      expect(runById(put1, historicalId)).not.toHaveProperty("dedupedCount");
      expect(refusal(() => legacyRows(legacyState(), sites, put1))).toBeUndefined();
      const server1 = legacyRows(legacyState(), sites, put1);

      // Later the default becomes ungenerated and a new scan opens the default task.
      const rescanned = m.runWorkflow({ ...loaded, site: unready }, "readiness");
      const defaultTask = must(
        rescanned.tasks.find((t) => t.dedupeKey === DEFAULT_READINESS_KEY && t.state !== "done"),
      );
      expect(must(rescanned.runs[0]).taskIds).toEqual([defaultTask.id]);
      const reloaded = saveReload(m, rescanned);
      expect(runById(reloaded, historicalId)).toEqual(historical);
      const put2 = await pushedState(reloaded);
      const after = runById(put2, historicalId);
      expect(after).not.toHaveProperty("scannedCount");
      expect(after).not.toHaveProperty("dedupedCount");
      expect(after).toMatchObject({ createdTasks: 0, taskIds: [] });
      expect(refusal(() => legacyRows(server1, sites, put2))).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("R4 item 2 case 2: a genuine default dedupe keeps scannedCount 1 and dedupedCount 1 after the task closes", async () => {
    const legacyRows = await serverLegacyRows();
    const sites = new Set([DEFAULT_SITE_ID, SIBLING_ID]);
    memoryWindow();
    try {
      const { m, state } = await twoSiteReadiness(false, true);
      const scanned = m.runWorkflow(m.runWorkflow(state, "readiness"), "readiness");
      const run2Id = must(scanned.runs[0]).id;
      expect(must(scanned.runs[0])).toMatchObject({
        createdTasks: 0, scannedCount: 2, dedupedCount: 1, taskIds: [], dedupeKey: DEFAULT_READINESS_KEY,
      });
      expect(must(scanned.runs[0]).linkedSiteId).toBeUndefined();
      expect(must(scanned.runs[1]).dedupeKey).toBeUndefined();
      const loaded = saveReload(m, scanned);
      expect(runById(loaded, run2Id).dedupeKey).toBe(DEFAULT_READINESS_KEY);
      const expected = { scannedCount: 1, dedupedCount: 1, createdTasks: 0, dedupeKey: DEFAULT_READINESS_KEY };
      const put1 = await pushedState(loaded);
      expect(runById(put1, run2Id)).toMatchObject(expected);
      expect(refusal(() => legacyRows(legacyState(), sites, put1))).toBeUndefined();
      const server1 = legacyRows(legacyState(), sites, put1);

      // Closing the default task (todo -> doing -> done) must not change run 2's projection.
      const defaultTask = must(loaded.tasks.find((t) => t.dedupeKey === DEFAULT_READINESS_KEY));
      const closed = m.transitionTask(m.transitionTask(loaded, defaultTask.id, "advance"), defaultTask.id, "advance");
      expect(must(closed.tasks.find((t) => t.id === defaultTask.id)).state).toBe("done");
      expect(closed.runs).toEqual(loaded.runs);
      const reloaded = saveReload(m, closed);
      const put2 = await pushedState(reloaded);
      expect(runById(put2, run2Id)).toMatchObject(expected);
      expect(refusal(() => legacyRows(server1, sites, put2))).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("R4 item 2: pure v1 readiness runs get no dedupeKey and keep their bytes; emptied sites still normalize", async () => {
    const { m, base, state } = await twoSiteReadiness(false, true);
    expect(base.sites).toBeUndefined();
    const v1 = m.runWorkflow(m.runWorkflow(base, "readiness"), "readiness");
    expect(v1.sites).toBeUndefined();
    expect(must(v1.runs[0])).toMatchObject({ createdTasks: 0, scannedCount: 1, dedupedCount: 1 });
    expect(v1.runs.every((r) => !("dedupeKey" in r))).toBe(true);
    expect(hasLocalMultiSiteData(v1)).toBe(false);
    const putV1 = await pushedState(v1);
    expect(JSON.stringify(putV1.runs)).toBe(JSON.stringify(v1.runs));

    const multi = m.runWorkflow(m.runWorkflow(state, "readiness"), "readiness");
    const proved = must(multi.runs[0]);
    const unproved = { ...proved, id: "run-unproved", dedupeKey: undefined };
    const emptied = withRows(legacyState(), { runs: [proved, unproved] });
    expect(hasLocalMultiSiteData(emptied)).toBe(true);
    const out = await pushedState(emptied);
    expect(runById(out, proved.id)).toMatchObject({ scannedCount: 1, dedupedCount: 1 });
    expect(runById(out, "run-unproved")).not.toHaveProperty("scannedCount");
    expect(runById(out, "run-unproved")).not.toHaveProperty("dedupedCount");
  });

  it("R5 edge: an imported untagged dedupedCount 2 run without scannedCount keeps no counts in the PUT", async () => {
    const legacyRows = await serverLegacyRows();
    const sibling2 = "site-r5-sib-2";
    const sites = new Set([DEFAULT_SITE_ID, SIBLING_ID, sibling2]);
    memoryWindow();
    try {
      const { m, state, unready } = await twoSiteReadiness(true, false);
      const created = m.createLocalSite(state, { id: sibling2, slug: "s-r5", draft: unready }, NOW);
      if (!created.ok) throw new Error(created.code);
      const edge = {
        id: "run-r5-edge", workflowId: "readiness", title: "Readiness", createdAt: NOW,
        createdTasks: 0, dedupedCount: 2, taskIds: [],
      };
      const imported = withRows(created.state, { runs: [edge] });
      expect(imported.sites?.length).toBe(2);
      const parsed = m.parseBackup(JSON.stringify(imported));
      if (!parsed.ok) throw new Error(parsed.reason);
      const parsedRun = runById(parsed.state, edge.id);
      expect(parsedRun).toMatchObject({ dedupedCount: 2, createdTasks: 0, taskIds: [] });
      expect("scannedCount" in parsedRun).toBe(false);
      expect("dedupeKey" in parsedRun).toBe(false);
      const loaded = saveReload(m, parsed.state);
      expect(runById(loaded, edge.id)).toEqual(parsedRun);

      const put = await pushedState(loaded);
      const sent = runById(put, edge.id);
      expect("scannedCount" in sent).toBe(false);
      expect("dedupedCount" in sent).toBe(false);
      expect(sent).toMatchObject({ createdTasks: 0, taskIds: [] });
      expect(refusal(() => legacyRows(legacyState(), sites, put))).toBeUndefined();

      // The same run after the local sites were emptied.
      const emptied = withRows(legacyState(), { runs: [edge] });
      const emptiedPut = await pushedState(emptied);
      const emptiedSent = runById(emptiedPut, edge.id);
      expect("scannedCount" in emptiedSent).toBe(false);
      expect("dedupedCount" in emptiedSent).toBe(false);
      expect(refusal(() => legacyRows(legacyState(), sites, emptiedPut))).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("R3 item 3: a visible mixed run is omitted whole and the server legacyRows guard accepts the PUT", async () => {
    const legacyRows = await serverLegacyRows();
    const defTask = {
      id: "t-def-ready", title: "Default readiness", source: "readiness", state: "todo", priority: "high",
      dedupeKey: `readiness:site:${DEFAULT_SITE_ID}`, linkedSiteId: DEFAULT_SITE_ID,
    };
    const mixedRun = {
      id: "run-mixed", workflowId: "readiness", title: "Readiness", createdAt: NOW,
      createdTasks: 2, scannedCount: 2, dedupedCount: 0, taskIds: [defTask.id, siblingTask.id],
    };
    const stored = withRows(legacyState(), { tasks: [defTask, siblingTask], runs: [mixedRun] });
    const visible = withRows(multiSiteState(), { tasks: [defTask, siblingTask], runs: [mixedRun] });
    const { calls, impl } = fakeFetch([{ status: 500, body: {} }]);
    await pushWorkspace(SESSION, visible, 3, undefined, "", impl).catch(() => undefined);
    expect(calls).toHaveLength(1);
    const raw = calls[0].rawBody ?? "";
    const put = (calls[0].body as { state: StudioState }).state;
    expect(raw).not.toContain(SIBLING_ID);
    expect(raw).not.toContain(siblingTask.id);
    expect(put.runs.map((r) => r.id)).not.toContain(mixedRun.id);
    expect(put.tasks.map((t) => t.id)).toEqual([defTask.id]);
    const sites = new Set([DEFAULT_SITE_ID, SIBLING_ID]);
    const merged = legacyRows(stored, sites, put);
    expect(merged.runs.find((r) => r.id === mixedRun.id)).toStrictEqual(mixedRun);
    expect(merged.tasks.find((t) => t.id === siblingTask.id)).toStrictEqual(siblingTask);
    // The Round 3 rewrite (default id only) is what the guard refuses with 403.
    const rewritten = { ...put, runs: [{ ...mixedRun, taskIds: [defTask.id], createdTasks: 1 }] };
    expect(refusal(() => legacyRows(stored, sites, rewritten))).toMatchObject(DENIED);
  });

  it("R3 item 4: a local default delist stays local and the server keeps its listing:site:* rows", async () => {
    const legacyRows = await serverLegacyRows();
    const m = await mods();
    const seed = m.createSeed();
    const products = seed.products.map((p) => ({ ...p, status: "ready" as const }));
    const pid = must(products.find((p) => p.description.trim() && p.seoTitle.trim())).id;
    const legacy = stateSchema.parse({
      ...seed,
      products,
      releases: [],
      restoreBackup: undefined,
      site: { ...seed.site, generated: true, productIds: [pid] },
    }) as StudioState;
    const s0 = m.reconcileLocalSites(legacy, NOW);
    const listed = m.reconcileLocalSites(m.createSiteRelease(s0, DEFAULT_SITE_ID).state, NOW);
    const held = m.delistLocalSite(listed, DEFAULT_SITE_ID, must(m.findSiteMetadata(listed)).siteRevision, LATER);
    if (!held.ok) throw new Error(held.code);
    const localListing = openListing(held.state);
    expect(localListing).toHaveLength(1);
    const serverListing = {
      id: "t-srv-listing", title: "Listing", source: "listing", state: "todo", priority: "high",
      dedupeKey: LISTING_KEY, linkedSiteId: DEFAULT_SITE_ID,
    };
    const stored = withRows(legacyState(), { tasks: [serverListing], runs: [] });
    const visible = new Set([DEFAULT_SITE_ID]);
    // Default-only data, with and without local site metadata.
    const bare = { ...held.state, siteMetadata: undefined, listingSource: undefined } as StudioState;
    for (const state of [held.state, bare]) {
      expect(hasLocalMultiSiteData(state)).toBe(true);
      const put = await pushedState(state);
      expect(JSON.stringify(put)).not.toContain("listing:site:");
      expect(refusal(() => legacyRows(stored, visible, put))).toBeUndefined();
      const merged = legacyRows(stored, visible, put);
      expect(merged.tasks.find((t) => t.id === serverListing.id)).toStrictEqual(serverListing);
      expect(merged.tasks.some((t) => t.id === localListing[0].id)).toBe(false);
      // The Round 3 payload, which carried the local listing row, is refused with 403.
      const leaked = { ...put, tasks: [...put.tasks, localListing[0]] };
      expect(refusal(() => legacyRows(stored, visible, leaked))).toMatchObject(DENIED);
    }
  });
});