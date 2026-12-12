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
    expect(result).toEqual({ ok: true, source: v1 });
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
