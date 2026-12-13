// M2-S6b: local, pure listing reconciler. Mirrors the server contract at
// server/src/modules/workspace/siteReconciler.ts and the relist/delist rules
// in server/src/db/repository.ts (f60e191d) so local and cloud modes agree.
import { z } from "zod";

/** A1 Q6=A reason literals. Blocker check order is the array prefix. */
export const LISTING_BLOCKER_ORDER = [
  "ARCHIVED",
  "DRAFT_NOT_GENERATED",
  "NO_READY_PRODUCT",
  "NO_SAVED_RELEASE",
  "SOURCE_BLOCKED",
] as const;
export type ListingBlocker = (typeof LISTING_BLOCKER_ORDER)[number];
export type ListingReason = ListingBlocker | "MANUAL_HOLD" | "RELIST_REQUIRED";

export type ListingState = "listed" | "unlisted" | "delisted";

export type ListingFields = {
  state: ListingState;
  source: "manual" | "auto" | null;
  automatic: boolean;
  reason: ListingReason | null;
  listedAt: string | null;
};

/** A site that has never been reconciled: automatic, not yet listed. */
export const INITIAL_LISTING: ListingFields = Object.freeze({
  state: "unlisted",
  source: null,
  automatic: true,
  reason: null,
  listedAt: null,
}) as ListingFields;

export type ListingInputs = {
  archived: boolean;
  generated: boolean;
  /** Products in the draft that are master-`ready` and not `excluded`. */
  effectiveReadyProductCount: number;
  savedReleaseCount: number;
  vetoed: boolean;
};

export function listingBlockers(input: ListingInputs): ListingBlocker[] {
  const blockers: ListingBlocker[] = [];
  if (input.archived) blockers.push("ARCHIVED");
  if (!input.generated) blockers.push("DRAFT_NOT_GENERATED");
  if (!input.effectiveReadyProductCount) blockers.push("NO_READY_PRODUCT");
  if (!input.savedReleaseCount) blockers.push("NO_SAVED_RELEASE");
  if (input.vetoed) blockers.push("SOURCE_BLOCKED");
  return blockers;
}

/**
 * Automatic reconciliation. Any delist (manual or automatic) is sticky:
 * recovery never re-lists on its own (OQ-4=B); it reports RELIST_REQUIRED.
 */
export function reconcileListing(
  prev: ListingFields | undefined,
  blockers: readonly ListingBlocker[],
  now: string,
): ListingFields {
  const current = prev ?? INITIAL_LISTING;
  const manual =
    current.source === "manual" ||
    (current.source == null && current.automatic === false);
  if (
    manual ||
    current.source === "auto" ||
    current.state === "delisted" ||
    (current.state === "listed" && blockers.length > 0)
  ) {
    return {
      state: "delisted",
      source: manual ? "manual" : "auto",
      automatic: false,
      reason: manual ? "MANUAL_HOLD" : (blockers[0] ?? "RELIST_REQUIRED"),
      listedAt: null,
    };
  }
  if (blockers.length > 0) {
    return { state: "unlisted", source: null, automatic: true, reason: blockers[0], listedAt: null };
  }
  return {
    state: "listed",
    source: null,
    automatic: true,
    reason: null,
    listedAt: current.state === "listed" && current.listedAt ? current.listedAt : now,
  };
}

export type ListingCommandError = {
  ok: false;
  status: 403 | 409 | 422;
  code:
    | "PERMISSION_DENIED"
    | "VERSION_CONFLICT"
    | "SITE_ALREADY_LISTED"
    | "SITE_NOT_ELIGIBLE_FOR_LISTING"
    | "VALIDATION_FAILED";
  blockers?: ListingBlocker[];
};
export type ListingCommandResult = { ok: true; listing: ListingFields } | ListingCommandError;

export type ListingCommand = {
  archived: boolean;
  siteRevision: number;
  expectedRevision: number;
};

/** Manual delist: an archived site is read-only (403). */
export function delistListing(cmd: ListingCommand): ListingCommandResult {
  if (cmd.archived) return { ok: false, status: 403, code: "PERMISSION_DENIED" };
  if (cmd.expectedRevision !== cmd.siteRevision)
    return { ok: false, status: 409, code: "VERSION_CONFLICT" };
  return {
    ok: true,
    listing: { state: "delisted", source: "manual", automatic: false, reason: "MANUAL_HOLD", listedAt: null },
  };
}

/** Explicit human re-list; requires `confirm: true` and the current revision. */
export function relistListing(
  prev: ListingFields | undefined,
  blockers: readonly ListingBlocker[],
  cmd: ListingCommand & { confirm: unknown },
  now: string,
): ListingCommandResult {
  if (cmd.confirm !== true) return { ok: false, status: 422, code: "VALIDATION_FAILED" };
  if (cmd.expectedRevision !== cmd.siteRevision)
    return { ok: false, status: 409, code: "VERSION_CONFLICT" };
  const current = prev ?? INITIAL_LISTING;
  if (current.state === "listed") return { ok: false, status: 409, code: "SITE_ALREADY_LISTED" };
  const next = reconcileListing(current, blockers, now);
  if (next.state !== "delisted" || blockers.length > 0) {
    return { ok: false, status: 422, code: "SITE_NOT_ELIGIBLE_FOR_LISTING", blockers: [...blockers] };
  }
  return { ok: true, listing: { state: "listed", source: null, automatic: true, reason: null, listedAt: now } };
}

// ----- listing review task (single per site) -----

export const listingTaskKey = (siteId: string) => `listing:site:${siteId}`;

export type ListingTaskPlan =
  | { kind: "none" }
  | { kind: "upsert"; dedupeKey: string; linkedSiteId: string; description: string }
  | { kind: "resolve"; dedupeKey: string; linkedSiteId: string };

/** Delisted keeps one open task; only a confirmed re-list resolves it. */
export function planListingTask(
  siteId: string,
  next: ListingFields,
  blockers: readonly ListingBlocker[],
  confirmedRelist = false,
): ListingTaskPlan {
  const dedupeKey = listingTaskKey(siteId);
  if (confirmedRelist) return { kind: "resolve", dedupeKey, linkedSiteId: siteId };
  if (next.state !== "delisted") return { kind: "none" };
  const description = [next.reason, ...blockers.filter((b) => b !== next.reason)].join(", ");
  return { kind: "upsert", dedupeKey, linkedSiteId: siteId, description };
}

// ----- merchant listing source (OQ-2=B) -----

export const listingSourceSchema = z
  .object({
    schemaVersion: z.literal(1),
    revision: z.number().int().safe().positive(),
    sites: z
      .array(z.object({ siteId: z.string().min(1), allowListing: z.boolean() }).strict())
      .refine((entries) => new Set(entries.map((e) => e.siteId)).size === entries.length, "Duplicate site ID"),
  })
  .strict();
export type ListingSource = z.infer<typeof listingSourceSchema>;

export type SourceReplaceResult =
  | { ok: true; unchanged: boolean; source: ListingSource }
  | { ok: false; code: "VALIDATION_FAILED" | "SITE_NOT_FOUND" | "VERSION_CONFLICT"; source: ListingSource | undefined };

/**
 * Canonical entry order and key order, as in server/src/db/repository.ts:485:
 * ascending `siteId` by UTF-16 code unit, keys `{ siteId, allowListing }`.
 */
export function canonicalListingSites(sites: ListingSource["sites"]): ListingSource["sites"] {
  return sites
    .map(({ siteId, allowListing }) => ({ siteId, allowListing }))
    .sort((a, b) => (a.siteId < b.siteId ? -1 : a.siteId > b.siteId ? 1 : 0));
}

/**
 * Validates a replacement file (A1 L42, server repository.ts:485-496). On any
 * failure the previous source is returned unchanged (rollback). IDs must be
 * known same-tenant sites. Resending the current revision with the same
 * canonical contents is an idempotent no-op; otherwise the revision must be
 * exactly the next one (the first accepted revision is 1).
 */
export function replaceListingSource(
  previous: ListingSource | undefined,
  candidate: unknown,
  knownSiteIds: ReadonlySet<string>,
): SourceReplaceResult {
  const parsed = listingSourceSchema.safeParse(candidate);
  if (!parsed.success) return { ok: false, code: "VALIDATION_FAILED", source: previous };
  if (parsed.data.sites.some((entry) => !knownSiteIds.has(entry.siteId)))
    return { ok: false, code: "SITE_NOT_FOUND", source: previous };
  const entries = canonicalListingSites(parsed.data.sites);
  if (
    previous &&
    parsed.data.revision === previous.revision &&
    JSON.stringify(canonicalListingSites(previous.sites)) === JSON.stringify(entries)
  )
    return { ok: true, unchanged: true, source: previous };
  if (parsed.data.revision !== (previous?.revision ?? 0) + 1)
    return { ok: false, code: "VERSION_CONFLICT", source: previous };
  return { ok: true, unchanged: false, source: { schemaVersion: 1, revision: parsed.data.revision, sites: entries } };
}

/** Sparse veto: only an explicit `allowListing: false` blocks a site. */
export function vetoedSiteIds(source: ListingSource | undefined): Set<string> {
  return new Set((source?.sites ?? []).filter((e) => !e.allowListing).map((e) => e.siteId));
}

// ----- quarter-hour UTC tick -----

export const LISTING_TICK_MS = 15 * 60_000;
export const quarterHourIndex = (nowMs: number) => Math.floor(nowMs / LISTING_TICK_MS);

/**
 * Runs once on the first tick, once per new UTC quarter hour, and only once
 * after any number of missed intervals; a repeated tick in the same quarter is
 * a no-op.
 */
export function listingTickDue(lastQuarter: number | undefined, nowMs: number) {
  const quarter = quarterHourIndex(nowMs);
  const due = lastQuarter === undefined || quarter > lastQuarter;
  return { due, lastQuarter: due ? quarter : lastQuarter };
}

// ----- manifest selection (OQ-1=B) -----

export type ManifestCandidate = {
  siteId: string;
  slug: string;
  name: string;
  listing: ListingFields | undefined;
  blockers: readonly ListingBlocker[];
  releases: readonly { id: string; version: number }[];
};

/**
 * Listed, automatically maintained, unblocked sites with their highest saved
 * release. `currentReleaseId` is not consulted, so a null pointer never blocks.
 */
export function selectManifestEntries(candidates: readonly ManifestCandidate[]) {
  return candidates.flatMap((c) => {
    const l = c.listing;
    if (!l || l.state !== "listed" || l.source !== null || !l.automatic) return [];
    if (c.blockers.length > 0 || c.releases.length === 0) return [];
    const latest = c.releases.reduce((a, b) => (a.version > b.version ? a : b));
    return [{ siteId: c.siteId, slug: c.slug, name: c.name, releaseId: latest.id, releaseVersion: latest.version }];
  });
}
