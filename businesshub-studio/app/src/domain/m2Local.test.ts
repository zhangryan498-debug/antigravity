import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  BACKUP_MEDIA_NOTICE,
  collectReferencedMediaIds,
  parseBackup,
  serializeBackup,
} from "./backup";
import { CloudRequestGuard, SiteRequestFence } from "./cloudRequestGuard";
import {
  DEFAULT_SITE_ID,
  DEFAULT_SITE_SLUG,
  listSites,
  normalizeLocalState,
  siteSchema,
  stateSchema,
  type StudioState,
  type Task,
} from "./model";
import {
  createSiteRelease,
  enforceReleaseStorageLimits,
  estimateStateUtf16Units,
  LOCAL_BUDGET_REFUSED_ERROR,
  LOCAL_STORAGE_BUDGET_UNITS,
  releasesForSite,
  restoreSiteRelease,
  revertRestoreBackup,
} from "./releaseHistory";
import { createSeed } from "./seed";
import { siteExportFilename } from "./staticExport";
import {
  autoResolveTasks,
  createRelease,
  enqueuePendingSave,
  loadOfflineDraft,
  loadState,
  LOCAL_STORAGE_UNAVAILABLE_ERROR,
  PENDING_QUEUE_UNREADABLE_ERROR,
  pendingSavesStorageKey,
  readActiveSiteId,
  readPendingSaves,
  runWorkflow,
  saveOfflineDraft,
  saveState,
  saveStateWithOutcome,
  toggleWorkflow,
  updateSiteDraft,
  writeActiveSiteId,
  type KeyValueStorage,
} from "./store";

const WORKSPACE_KEY = "businesshub-studio:v1";
const SIBLING = "site-b";

function must<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) throw new Error("missing value");
  return value;
}

function memoryStorage(): KeyValueStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {
    promise,
    resolve: (v: T) => resolve(v),
    reject: (e: unknown) => reject(e),
  };
}

/** v1 single-site state: two ready products, a generated draft, no multi-site fields. */
function singleSite(): StudioState {
  const state = createSeed();
  state.products = state.products.map((p, index) =>
    index < 2 ? { ...p, status: "ready" as const } : p,
  );
  const first = must(state.products[0]);
  state.site = { ...state.site, generated: true, productIds: [first.id] };
  return state;
}

/** Same state plus one sibling site whose ordered assortment differs. */
function multiSite(): StudioState {
  const state = singleSite();
  const [first, second] = [must(state.products[0]), must(state.products[1])];
  state.sites = [
    {
      id: SIBLING,
      slug: SIBLING,
      draft: {
        ...state.site,
        brand: "Site B",
        productIds: [second.id, first.id],
      },
    },
  ];
  return state;
}

function legacyReadinessTask(dedupeKey: string): Task {
  return {
    id: `legacy-${dedupeKey}`,
    title: "生成站点草稿并关联已审核商品",
    source: "站点就绪检查",
    state: "todo",
    priority: "high",
    dedupeKey,
    linkedView: "site",
  };
}

const DEFAULT_FAMILY = [
  "readiness",
  "readiness:site",
  "readiness:site:site-default",
];

describe("M2-S6a additive schemaVersion 1 and idempotent v1 upgrade", () => {
  it("imports a v1 single-site fixture twice with identical history, order and site-default binding", () => {
    const fixture = createRelease(singleSite());
    fixture.tasks.unshift(legacyReadinessTask("readiness"));
    const text = JSON.stringify(fixture);

    const first = parseBackup(text);
    if (!first.ok) throw new Error(first.reason);
    const second = parseBackup(serializeBackup(first.state));
    if (!second.ok) throw new Error(second.reason);
    const again = parseBackup(text);
    if (!again.ok) throw new Error(again.reason);

    expect(first.state).toEqual(fixture);
    expect(JSON.stringify(second.state)).toBe(JSON.stringify(first.state));
    expect(JSON.stringify(again.state)).toBe(JSON.stringify(first.state));
    expect(second.state.schemaVersion).toBe(1);
    expect(second.state.site.productIds).toEqual(fixture.site.productIds);
    expect(second.state.releases).toEqual(fixture.releases);
    expect(second.state.releases.every((r) => r.siteId === undefined)).toBe(
      true,
    );
    expect(releasesForSite(second.state, DEFAULT_SITE_ID)).toHaveLength(
      fixture.releases.length,
    );
    expect("sites" in second.state).toBe(false);
    expect("restoreBackupsBySite" in second.state).toBe(false);
  });

  it("keeps zero .default() on siteSchema and exact draft round-trips", () => {
    const defaults = Object.values(siteSchema.shape).filter(
      (field) => field instanceof z.ZodDefault,
    );
    expect(defaults).toHaveLength(0);
    const draft = singleSite().site;
    expect(JSON.stringify(siteSchema.parse(draft))).toBe(JSON.stringify(draft));
  });

  it("normalizes multi-site JSON idempotently and never lets a sibling replace state.site", () => {
    const state = multiSite();
    const sibling = must(state.sites?.[0]);
    state.sites = [
      sibling,
      { ...sibling, draft: { ...sibling.draft, brand: "Duplicate" } },
      {
        id: DEFAULT_SITE_ID,
        slug: "impostor",
        draft: { ...state.site, brand: "Impostor" },
      },
    ];
    const once = normalizeLocalState(state);
    const twice = normalizeLocalState(once);
    expect(twice).toEqual(once);
    expect(once.sites).toEqual([sibling]);
    expect(once.site).toEqual(state.site);

    const storage = memoryStorage();
    expect(
      writeActiveSiteId({ accountId: "a1", tenantId: "t1" }, SIBLING, storage),
    ).toEqual({ ok: true });
    const edited = updateSiteDraft(once, SIBLING, {
      ...sibling.draft,
      headline: "Only B",
    });
    expect(edited.site).toEqual(once.site);
    expect(must(edited.sites?.[0]).draft.headline).toBe("Only B");
  });
});

describe("M2-S6a user-local selection and offline partitioning", () => {
  it("partitions active site by (accountId, tenantId) outside workspace state", () => {
    const storage = memoryStorage();
    writeActiveSiteId({ accountId: "a1", tenantId: "t1" }, SIBLING, storage);
    expect(readActiveSiteId({ accountId: "a1", tenantId: "t1" }, storage)).toBe(
      SIBLING,
    );
    expect(readActiveSiteId({ accountId: "a2", tenantId: "t1" }, storage)).toBe(
      DEFAULT_SITE_ID,
    );
    expect(readActiveSiteId({ accountId: "a1", tenantId: "t2" }, storage)).toBe(
      DEFAULT_SITE_ID,
    );
    expect(storage.map.has(WORKSPACE_KEY)).toBe(false);
    // Separators inside ids cannot make two scopes share a key.
    writeActiveSiteId({ accountId: "a:b", tenantId: "c" }, "x", storage);
    expect(readActiveSiteId({ accountId: "a", tenantId: "b:c" }, storage)).toBe(
      DEFAULT_SITE_ID,
    );
  });

  it("partitions offline drafts and pending saves by (accountId, tenantId, siteId)", () => {
    const storage = memoryStorage();
    const state = multiSite();
    const draftB = must(state.sites?.[0]).draft;
    const scopeA = { accountId: "a1", tenantId: "t1", siteId: DEFAULT_SITE_ID };
    const scopeB = { ...scopeA, siteId: SIBLING };
    expect(saveOfflineDraft(scopeA, state.site, storage)).toEqual({ ok: true });
    expect(saveOfflineDraft(scopeB, draftB, storage)).toEqual({ ok: true });
    expect(loadOfflineDraft(scopeA, storage)).toEqual(state.site);
    expect(loadOfflineDraft(scopeB, storage)).toEqual(draftB);
    expect(
      loadOfflineDraft({ ...scopeA, accountId: "a2" }, storage),
    ).toBeNull();
    expect(loadOfflineDraft({ ...scopeA, tenantId: "t2" }, storage)).toBeNull();

    const entry = {
      id: "q1",
      queuedAt: "2026-12-11T00:00:00.000Z",
      expectedRevision: 3,
      draft: draftB,
    };
    expect(enqueuePendingSave(scopeB, entry, storage)).toEqual({ ok: true });
    expect(readPendingSaves(scopeB, storage)).toEqual([entry]);
    expect(readPendingSaves(scopeA, storage)).toEqual([]);
    expect(readPendingSaves({ ...scopeB, tenantId: "t2" }, storage)).toEqual(
      [],
    );
  });
});

describe("M2-S6a late-response discard", () => {
  const scope = { accountId: "a1", tenantId: "t1", siteId: DEFAULT_SITE_ID };
  const switches: [
    string,
    (guard: CloudRequestGuard, fence: SiteRequestFence) => void,
  ][] = [
    ["account switch", (_g, f) => f.noteScope({ ...scope, accountId: "a2" })],
    ["tenant switch", (_g, f) => f.noteScope({ ...scope, tenantId: "t2" })],
    ["site switch", (_g, f) => f.noteScope({ ...scope, siteId: SIBLING })],
    [
      "sign-out",
      (g, f) => {
        g.invalidate();
        f.noteScope(null);
      },
    ],
  ];

  it.each(switches)(
    "discards a late success after %s",
    async (_name, change) => {
      const guard = new CloudRequestGuard();
      const fence = new SiteRequestFence(guard, scope);
      let activeDraft = "draft-A";
      const late = deferred<string>();
      const pending = fence.run(
        () => late.promise,
        (value) => {
          activeDraft = value;
        },
      );
      change(guard, fence);
      late.resolve("stale-draft");
      await expect(pending).resolves.toBe("discarded");
      expect(activeDraft).toBe("draft-A");
    },
  );

  it.each(switches)(
    "discards a late failure after %s",
    async (_name, change) => {
      const guard = new CloudRequestGuard();
      const fence = new SiteRequestFence(guard, scope);
      const late = deferred<string>();
      const pending = fence.run(
        () => late.promise,
        () => undefined,
      );
      change(guard, fence);
      late.reject(new Error("late 401"));
      await expect(pending).resolves.toBe("discarded");
    },
  );

  it("applies a response when the scope did not change", async () => {
    const fence = new SiteRequestFence(new CloudRequestGuard(), scope);
    let activeDraft = "draft-A";
    fence.noteScope({ ...scope });
    await expect(
      fence.run(
        async () => "fresh",
        (v) => {
          activeDraft = v;
        },
      ),
    ).resolves.toBe("applied");
    expect(activeDraft).toBe("fresh");
  });
});

describe("M2-S6a local multi-site readiness", () => {
  function failingBoth(legacyKeys: string[]): StudioState {
    const state = toggleWorkflow(multiSite(), "readiness");
    state.site = { ...state.site, generated: false };
    const sibling = must(state.sites?.[0]);
    sibling.draft = { ...sibling.draft, productIds: [] };
    legacyKeys.forEach((key) => state.tasks.unshift(legacyReadinessTask(key)));
    return state;
  }

  const openDefault = (state: StudioState) =>
    state.tasks.filter(
      (t) => DEFAULT_FAMILY.includes(t.dedupeKey ?? "") && t.state !== "done",
    );
  const siblingTasks = (state: StudioState) =>
    state.tasks.filter((t) => t.dedupeKey === `readiness:site:${SIBLING}`);

  it.each([["readiness"], ["readiness:site"]])(
    "converges legacy key %s on site-default idempotently while the sibling keeps its own task",
    (legacyKey) => {
      const start = failingBoth([legacyKey]);
      const first = runWorkflow(start, "readiness");
      const second = runWorkflow(first, "readiness");

      expect(first.runs[0]?.scannedCount).toBe(2);
      expect(first.runs[0]?.createdTasks).toBe(1);
      expect(first.runs[0]?.dedupedCount).toBe(1);
      expect(second.runs[0]?.createdTasks).toBe(0);
      expect(second.runs[0]?.dedupedCount).toBe(2);
      expect(openDefault(second)).toHaveLength(1);
      expect(openDefault(second)[0]?.dedupeKey).toBe(legacyKey);
      expect(siblingTasks(second)).toHaveLength(1);
      expect(siblingTasks(second)[0]?.linkedSiteId).toBe(SIBLING);

      const fixed = structuredClone(second);
      fixed.site = { ...fixed.site, generated: true };
      const resolved = autoResolveTasks(fixed).state;
      expect(openDefault(resolved)).toHaveLength(0);
      expect(siblingTasks(resolved)[0]?.state).toBe("todo");

      const rerun = runWorkflow(resolved, "readiness");
      expect(rerun.runs[0]?.createdTasks).toBe(0);
      expect(openDefault(rerun)).toHaveLength(0);
      expect(
        siblingTasks(rerun).filter((t) => t.state !== "done"),
      ).toHaveLength(1);
    },
  );

  it("auto-resolves both legacy keys at once when site-default becomes ready", () => {
    const start = failingBoth(["readiness", "readiness:site"]);
    const ran = runWorkflow(runWorkflow(start, "readiness"), "readiness");
    expect(openDefault(ran)).toHaveLength(2);
    expect(
      ran.tasks.filter((t) => t.dedupeKey === "readiness:site:site-default"),
    ).toHaveLength(0);
    const fixed = structuredClone(ran);
    fixed.site = { ...fixed.site, generated: true };
    const resolved = autoResolveTasks(fixed);
    expect(openDefault(resolved.state)).toHaveLength(0);
    expect(siblingTasks(resolved.state)[0]?.state).toBe("todo");
  });

  it("emits readiness:site:<siteId> with linkedSiteId for every failing site when no legacy task exists", () => {
    const ran = runWorkflow(failingBoth([]), "readiness");
    const keys = ran.tasks.map((t) => [t.dedupeKey, t.linkedSiteId]);
    expect(keys).toContainEqual([
      "readiness:site:site-default",
      DEFAULT_SITE_ID,
    ]);
    expect(keys).toContainEqual([`readiness:site:${SIBLING}`, SIBLING]);
  });
});

describe("M2-S6a site-scoped release and restore", () => {
  it("restoring Site A leaves Site B and master products untouched", () => {
    const a1 = createSiteRelease(multiSite(), DEFAULT_SITE_ID);
    const b1 = createSiteRelease(a1.state, SIBLING);
    expect([a1.newVersion, b1.newVersion]).toEqual([1, 1]);
    const originalHeadline = b1.state.site.headline;
    const edited = updateSiteDraft(b1.state, DEFAULT_SITE_ID, {
      ...b1.state.site,
      headline: "Edited A",
    });
    const releaseA = must(releasesForSite(edited, DEFAULT_SITE_ID)[0]);

    const restored = restoreSiteRelease(edited, DEFAULT_SITE_ID, releaseA.id);
    expect(restored.outcome).toEqual({ ok: true });
    expect(restored.newVersion).toBe(2);
    expect(restored.state.site.headline).toBe(originalHeadline);
    expect(restored.state.products).toEqual(edited.products);
    expect(restored.state.sites).toEqual(edited.sites);
    expect(releasesForSite(restored.state, SIBLING)).toEqual(
      releasesForSite(edited, SIBLING),
    );
    expect(restored.state.restoreBackup?.siteId).toBe(DEFAULT_SITE_ID);
    expect(restored.state.restoreBackup?.site.headline).toBe("Edited A");
    expect(restored.state.restoreBackupsBySite).toBeUndefined();
    expect(must(restored.state.releases[0]).siteId).toBe(DEFAULT_SITE_ID);

    const releaseB = must(releasesForSite(restored.state, SIBLING)[0]);
    const restoredB = restoreSiteRelease(restored.state, SIBLING, releaseB.id);
    expect(restoredB.state.site).toEqual(restored.state.site);
    expect(restoredB.state.restoreBackup).toEqual(restored.state.restoreBackup);
    expect(restoredB.state.restoreBackupsBySite?.[SIBLING]?.siteId).toBe(
      SIBLING,
    );
    expect(restoredB.state.products).toEqual(edited.products);
    expect(() => restoreSiteRelease(edited, SIBLING, releaseA.id)).toThrow();
  });
});

describe("M2-S6a all-site media GC", () => {
  it("keeps media referenced only by an inactive sibling site", () => {
    const created = createSiteRelease(multiSite(), SIBLING).state;
    const snapshot = must(created.releases[0]);
    const product = must(snapshot.products[0]) as unknown as {
      media: { id: string }[];
    };
    product.media = [{ id: "media-sibling-only" }];
    expect(
      created.products.some((p) =>
        (p.media ?? []).some((m) => m.id === "media-sibling-only"),
      ),
    ).toBe(false);
    expect(collectReferencedMediaIds(created).has("media-sibling-only")).toBe(
      true,
    );
    expect(BACKUP_MEDIA_NOTICE).toBe(
      "备份不含图片文件，换设备恢复后需要重新上传",
    );
  });
});

describe("M2-S6a byte budget refusal", () => {
  function oversized(): StudioState {
    const state = createSiteRelease(multiSite(), DEFAULT_SITE_ID).state;
    state.site = { ...state.site, headline: "Unsaved local edit" };
    state.runs = [
      {
        id: "run-big",
        workflowId: "stock",
        title: "big",
        createdAt: "2026-12-11T00:00:00.000Z",
        createdTasks: 0,
        failedReason: "x".repeat(LOCAL_STORAGE_BUDGET_UNITS),
      },
    ];
    return state;
  }

  it("refuses an over-budget save loudly and keeps the stored copy and the local edit", () => {
    const storage = memoryStorage();
    const small = multiSite();
    expect(saveStateWithOutcome(small, storage)).toEqual({ ok: true });
    const stored = storage.map.get(WORKSPACE_KEY);
    const big = oversized();
    expect(saveStateWithOutcome(big, storage)).toEqual({
      ok: false,
      error: LOCAL_BUDGET_REFUSED_ERROR,
    });
    expect(storage.map.get(WORKSPACE_KEY)).toBe(stored);
    expect(big.site.headline).toBe("Unsaved local edit");
  });

  it("refuses an over-budget site release without dropping snapshots", () => {
    const big = oversized();
    const before = big.releases.length;
    const result = createSiteRelease(big, DEFAULT_SITE_ID);
    expect(result.outcome).toEqual({
      ok: false,
      error: LOCAL_BUDGET_REFUSED_ERROR,
    });
    expect(result.newVersion).toBeNull();
    expect(result.state).toBe(big);
    expect(result.state.releases).toHaveLength(before);
    expect(result.state.site.headline).toBe("Unsaved local edit");
  });
});

describe("M2-S6a ZIP naming", () => {
  it("names Site A and Site B exports by slug so they never collide", () => {
    const release = { isDraft: false, version: 3 };
    const draft = { isDraft: true, version: 3 };
    expect(siteExportFilename("site-a", release)).toBe("site-a-v3.zip");
    expect(siteExportFilename("site-b", release)).toBe("site-b-v3.zip");
    expect(siteExportFilename("site-a", draft)).toBe("site-a-draft.zip");
    expect(siteExportFilename("site-b", draft)).toBe("site-b-draft.zip");
    expect(siteExportFilename("site-a", release)).not.toBe(
      siteExportFilename("site-b", release),
    );
  });
});

describe("M2-S6a Round 1 remediation (Role 2)", () => {
  it("R1-1: the default site slug is default-site and sibling slugs up to 64 chars are accepted", () => {
    expect(DEFAULT_SITE_SLUG).toBe("default-site");
    expect(listSites(singleSite())[0]?.slug).toBe("default-site");
    expect(
      siteExportFilename(DEFAULT_SITE_SLUG, { isDraft: false, version: 1 }),
    ).toBe("default-site-v1.zip");
    expect(
      siteExportFilename(DEFAULT_SITE_SLUG, { isDraft: true, version: 1 }),
    ).toBe("default-site-draft.zip");

    const slug64 = "s".repeat(64);
    const state = multiSite();
    must(state.sites?.[0]).slug = slug64;
    expect(stateSchema.safeParse(state).success).toBe(true);
    const parsed = parseBackup(JSON.stringify(state));
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.state.sites?.[0]?.slug).toBe(slug64);

    const tooLong = structuredClone(state);
    must(tooLong.sites?.[0]).slug = "s".repeat(65);
    expect(stateSchema.safeParse(tooLong).success).toBe(false);
  });

  /** Default releases v<count>..v1 (newest first) followed by Site B's single, oldest snapshot. */
  function withSiblingOldest(count: number) {
    const base = createSiteRelease(multiSite(), SIBLING).state;
    const sibling = structuredClone(must(releasesForSite(base, SIBLING)[0]));
    const template = must(createRelease(base).releases[0]);
    expect(template.siteId).toBeUndefined();
    const defaults = Array.from({ length: count }, (_, i) => ({
      ...structuredClone(template),
      id: `default-${count - i}`,
      version: count - i,
    }));
    const state: StudioState = {
      ...structuredClone(base),
      releases: [...defaults, sibling],
    };
    return { state, sibling, defaults };
  }

  it("R1-2: count trimming only evicts default-site snapshots; Site B's oldest snapshot survives byte-for-byte", () => {
    const { state, sibling } = withSiblingOldest(51);
    const byCount = enforceReleaseStorageLimits(state);
    expect(byCount.trimmedByCount).toBe(1);
    const kept = releasesForSite(byCount.state, DEFAULT_SITE_ID);
    expect(kept).toHaveLength(50);
    expect(kept[0]?.version).toBe(51);
    expect(kept[49]?.version).toBe(2);
    expect(JSON.stringify(releasesForSite(byCount.state, SIBLING))).toBe(
      JSON.stringify([sibling]),
    );

    const at50 = withSiblingOldest(50);
    const created = createRelease(at50.state);
    const createdDefault = releasesForSite(created, DEFAULT_SITE_ID);
    expect(createdDefault).toHaveLength(50);
    expect(createdDefault[0]?.version).toBe(51);
    expect(createdDefault.some((r) => r.version === 1)).toBe(false);
    expect(JSON.stringify(releasesForSite(created, SIBLING))).toBe(
      JSON.stringify([at50.sibling]),
    );
  });

  it("R1-2: byte-budget trimming only evicts default-site snapshots; Site B's oldest snapshot survives byte-for-byte", () => {
    const { state, sibling, defaults } = withSiblingOldest(51);
    const budget = estimateStateUtf16Units({
      ...state,
      releases: [...defaults.slice(0, 5), sibling],
    });
    const byBytes = enforceReleaseStorageLimits(state, 50, budget);
    expect(byBytes.trimmedByCount).toBe(1);
    expect(byBytes.trimmedByBytes).toBeGreaterThan(0);
    expect(byBytes.utf16Units).toBeLessThanOrEqual(budget);
    expect(releasesForSite(byBytes.state, DEFAULT_SITE_ID)[0]?.version).toBe(
      51,
    );
    expect(JSON.stringify(releasesForSite(byBytes.state, SIBLING))).toBe(
      JSON.stringify([sibling]),
    );

    const starved = enforceReleaseStorageLimits(state, 50, 1);
    const left = releasesForSite(starved.state, DEFAULT_SITE_ID);
    expect(left).toHaveLength(1);
    expect(left[0]?.version).toBe(51);
    expect(starved.trimmedTotal).toBe(50);
    expect(JSON.stringify(releasesForSite(starved.state, SIBLING))).toBe(
      JSON.stringify([sibling]),
    );
  });

  it("R1-3: a multi-site state whose sibling is archived still emits readiness:site:site-default", () => {
    const state = toggleWorkflow(multiSite(), "readiness");
    must(state.sites?.[0]).archived = true;
    state.site = { ...state.site, generated: false };
    state.tasks = state.tasks.filter(
      (t) => !t.dedupeKey?.startsWith("readiness"),
    );
    const ran = runWorkflow(state, "readiness");
    expect(ran.runs[0]?.scannedCount).toBe(1);
    const emitted = ran.tasks.filter((t) =>
      t.dedupeKey?.startsWith("readiness"),
    );
    expect(emitted).toHaveLength(1);
    expect(emitted[0]?.dedupeKey).toBe("readiness:site:site-default");
    expect(emitted[0]?.linkedSiteId).toBe(DEFAULT_SITE_ID);

    // §3.6: a pure v1 state (no `sites`) also emits the canonical key.
    const v1 = toggleWorkflow(singleSite(), "readiness");
    v1.site = { ...v1.site, generated: false };
    v1.tasks = v1.tasks.filter((t) => !t.dedupeKey?.startsWith("readiness"));
    const v1Ran = runWorkflow(v1, "readiness");
    const v1Emitted = v1Ran.tasks.filter((t) =>
      t.dedupeKey?.startsWith("readiness"),
    );
    expect(v1Emitted.map((t) => [t.dedupeKey, t.linkedSiteId])).toEqual([
      ["readiness:site:site-default", DEFAULT_SITE_ID],
    ]);
  });
});

describe("M2-S6a Round 2 remediation (Role 1)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const SAVED_AT = "2026-12-11T00:00:00.000Z";

  function countingStorage(seed: Record<string, string> = {}) {
    const base = memoryStorage();
    Object.entries(seed).forEach(([k, v]) => base.map.set(k, v));
    let writes = 0;
    const storage: KeyValueStorage & {
      map: Map<string, string>;
      writes: () => number;
    } = {
      map: base.map,
      writes: () => writes,
      getItem: base.getItem,
      setItem: (key: string, value: string) => {
        writes += 1;
        base.setItem(key, value);
      },
      removeItem: base.removeItem,
    };
    return storage;
  }

  function backupOf(state: StudioState, brand: string) {
    return {
      savedAt: SAVED_AT,
      targetVersion: 1,
      site: { ...state.site, brand },
    };
  }

  const accepts = (state: StudioState) =>
    parseBackup(JSON.stringify(state)).ok;

  it("R2-1: rejects a sibling-tagged top-level restoreBackup and conflicting restoreBackupsBySite keys or owners", () => {
    const state = multiSite();
    const backup = backupOf(state, "Sibling B");
    const topSibling = { ...state, restoreBackup: { ...backup, siteId: SIBLING } };
    expect(stateSchema.safeParse(topSibling).success).toBe(false);
    expect(accepts(topSibling)).toBe(false);
    const conflicting: StudioState["restoreBackupsBySite"][] = [
      { [DEFAULT_SITE_ID]: backup },
      { "": backup },
      { [SIBLING]: { ...backup, siteId: "site-c" } },
      { [SIBLING]: { ...backup, siteId: DEFAULT_SITE_ID } },
    ];
    conflicting.forEach((restoreBackupsBySite) => {
      expect(accepts({ ...state, restoreBackupsBySite })).toBe(false);
    });
    expect(
      accepts({
        ...state,
        restoreBackup: { ...backup, siteId: DEFAULT_SITE_ID },
        restoreBackupsBySite: { [SIBLING]: { ...backup, siteId: SIBLING } },
      }),
    ).toBe(true);
    expect(
      accepts({
        ...state,
        restoreBackup: backup,
        restoreBackupsBySite: { [SIBLING]: backup },
      }),
    ).toBe(true);
  });

  it("R2-1/R2-2: loadState rejects cross-site backup and slug tampering and falls back to the seed", () => {
    const state = multiSite();
    const tampered: StudioState[] = [
      { ...state, restoreBackup: { ...backupOf(state, "B"), siteId: SIBLING } },
      {
        ...state,
        sites: [{ ...must(state.sites?.[0]), slug: DEFAULT_SITE_SLUG }],
      },
    ];
    tampered.forEach((bad) => {
      const storage = countingStorage({ [WORKSPACE_KEY]: JSON.stringify(bad) });
      vi.stubGlobal("window", { localStorage: storage });
      const loaded = loadState();
      expect(loaded.sites).toBeUndefined();
      expect(loaded.restoreBackup).toBeUndefined();
    });
  });

  it("R2-1: revertRestoreBackup refuses a sibling-tagged backup without touching state.site; legacy and site-default backups still revert", () => {
    const state = multiSite();
    const tampered: StudioState = {
      ...structuredClone(state),
      restoreBackup: { ...backupOf(state, "Sibling B"), siteId: SIBLING },
    };
    const before = structuredClone(tampered.site);
    expect(() => revertRestoreBackup(tampered)).toThrow();
    expect(tampered.site).toEqual(before);
    expect(tampered.restoreBackup?.siteId).toBe(SIBLING);

    [undefined, DEFAULT_SITE_ID].forEach((siteId) => {
      const backup = backupOf(state, "Restored A");
      const legacy: StudioState = {
        ...structuredClone(state),
        restoreBackup: siteId === undefined ? backup : { ...backup, siteId },
      };
      const reverted = revertRestoreBackup(legacy);
      expect(reverted.site.brand).toBe("Restored A");
      expect(reverted.restoreBackup).toBeUndefined();
      expect(reverted.sites).toEqual(legacy.sites);
    });
  });

  it("R2-2: enforces the slug pattern, 2–64 length, reserved names and uniqueness", () => {
    const withSlugs = (...slugs: string[]): StudioState => {
      const state = multiSite();
      const template = must(state.sites?.[0]);
      state.sites = slugs.map((slug, i) => ({
        ...structuredClone(template),
        id: `sibling-${i}`,
        slug,
      }));
      return state;
    };
    expect(accepts(withSlugs("ab", "s".repeat(64), SIBLING, "a1-b2-c3"))).toBe(
      true,
    );
    const rejected: string[][] = [
      [SIBLING, SIBLING],
      [DEFAULT_SITE_SLUG],
      [DEFAULT_SITE_ID],
      ["Site-B"],
      ["site_b"],
      ["-site"],
      ["site--b"],
      ["site b"],
      ["site-"],
      ["a"],
      ["s".repeat(65)],
    ];
    rejected.forEach((slugs) => {
      const state = withSlugs(...slugs);
      expect(stateSchema.safeParse(state).success).toBe(false);
      expect(accepts(state)).toBe(false);
    });
  });

  it("R2-2: valid slugs give distinct draft and same-version ZIP names; invalid slugs are rejected", () => {
    const draft = { isDraft: true, version: 2 };
    const release = { isDraft: false, version: 2 };
    const slugs = [DEFAULT_SITE_SLUG, SIBLING, "ab", "s".repeat(64)];
    const names = slugs.flatMap((slug) => [
      siteExportFilename(slug, draft),
      siteExportFilename(slug, release),
    ]);
    expect(new Set(names).size).toBe(names.length);
    expect(siteExportFilename("ab", release)).toBe("ab-v2.zip");
    [
      "",
      "a",
      "s".repeat(65),
      "Default-Site",
      "default_site",
      "-default-site",
      "default--site",
      "default site",
    ].forEach((bad) => {
      expect(() => siteExportFilename(bad, draft)).toThrow();
    });
  });

  it("R2-3: a throwing read or corrupt queue aborts enqueue with zero writes and the prior queue intact", () => {
    const scope = { accountId: "a1", tenantId: "t1", siteId: SIBLING };
    const draft = must(multiSite().sites?.[0]).draft;
    const entry = { id: "q2", queuedAt: SAVED_AT, expectedRevision: 4, draft };
    const key = pendingSavesStorageKey(scope);
    const priorText = JSON.stringify([{ ...entry, id: "q1" }]);

    const throwing = countingStorage({ [key]: priorText });
    throwing.getItem = () => {
      throw new Error("read failed");
    };
    expect(enqueuePendingSave(scope, entry, throwing)).toEqual({
      ok: false,
      error: PENDING_QUEUE_UNREADABLE_ERROR,
    });
    expect(throwing.writes()).toBe(0);
    expect(throwing.map.get(key)).toBe(priorText);

    ["{not json", '[{"id":1}]', ""].forEach((corrupt) => {
      const storage = countingStorage({ [key]: corrupt });
      expect(enqueuePendingSave(scope, entry, storage)).toEqual({
        ok: false,
        error: PENDING_QUEUE_UNREADABLE_ERROR,
      });
      expect(storage.writes()).toBe(0);
      expect(storage.map.get(key)).toBe(corrupt);
    });

    const absent = countingStorage();
    expect(enqueuePendingSave(scope, entry, absent)).toEqual({ ok: true });
    expect(absent.writes()).toBe(1);
  });

  it("R2-3: every local write reports an explicit failure when storage is unavailable", () => {
    const scope = { accountId: "a1", tenantId: "t1", siteId: SIBLING };
    const state = multiSite();
    const draft = must(state.sites?.[0]).draft;
    const failed = { ok: false, error: LOCAL_STORAGE_UNAVAILABLE_ERROR };
    expect(saveOfflineDraft(scope, draft, null)).toEqual(failed);
    expect(writeActiveSiteId(scope, SIBLING, null)).toEqual(failed);
    expect(
      enqueuePendingSave(
        scope,
        { id: "q1", queuedAt: SAVED_AT, expectedRevision: 1, draft },
        null,
      ),
    ).toEqual(failed);
    expect(saveStateWithOutcome(state, null)).toEqual(failed);
  });

  /** A state whose serialized JSON is exactly `units` UTF-16 code units. */
  function sizedState(units: number): StudioState {
    const state = multiSite();
    state.site = { ...state.site, headline: "Unsaved local edit" };
    state.runs = [
      {
        id: "run-pad",
        workflowId: "stock",
        title: "pad",
        createdAt: SAVED_AT,
        createdTasks: 0,
        failedReason: "",
      },
    ];
    const base = JSON.stringify(state).length;
    must(state.runs[0]).failedReason = "x".repeat(units - base);
    expect(JSON.stringify(state).length).toBe(units);
    return state;
  }

  it("R2-4: saveState and saveStateWithOutcome refuse one unit over budget with zero writes and accept an at-budget save", () => {
    const over = sizedState(LOCAL_STORAGE_BUDGET_UNITS + 1);
    const atBudget = sizedState(LOCAL_STORAGE_BUDGET_UNITS);
    const priorText = JSON.stringify(multiSite());

    const active = countingStorage({ [WORKSPACE_KEY]: priorText });
    vi.stubGlobal("window", { localStorage: active });
    expect(() => saveState(over)).toThrow(LOCAL_BUDGET_REFUSED_ERROR);
    expect(active.writes()).toBe(0);
    expect(active.map.get(WORKSPACE_KEY)).toBe(priorText);
    expect(over.site.headline).toBe("Unsaved local edit");
    saveState(atBudget);
    expect(active.writes()).toBe(1);
    expect(active.map.get(WORKSPACE_KEY)).toBe(JSON.stringify(atBudget));

    const checked = countingStorage({ [WORKSPACE_KEY]: priorText });
    expect(saveStateWithOutcome(over, checked)).toEqual({
      ok: false,
      error: LOCAL_BUDGET_REFUSED_ERROR,
    });
    expect(checked.writes()).toBe(0);
    expect(checked.map.get(WORKSPACE_KEY)).toBe(priorText);
    expect(over.site.headline).toBe("Unsaved local edit");
    expect(saveStateWithOutcome(atBudget, checked)).toEqual({ ok: true });
    expect(checked.writes()).toBe(1);
  });

  it("R2-5: a pure v1 workspace emits readiness:site:site-default with linkedSiteId on run 1 and dedupes on run 2", () => {
    const v1 = toggleWorkflow(singleSite(), "readiness");
    v1.site = { ...v1.site, generated: false };
    v1.tasks = v1.tasks.filter((t) => !t.dedupeKey?.startsWith("readiness"));
    expect(v1.sites).toBeUndefined();
    const readiness = (s: StudioState) =>
      s.tasks.filter((t) => t.dedupeKey?.startsWith("readiness"));

    const first = runWorkflow(v1, "readiness");
    expect(first.runs[0]?.createdTasks).toBe(1);
    expect(
      readiness(first).map((t) => [t.dedupeKey, t.linkedSiteId, t.title]),
    ).toEqual([
      ["readiness:site:site-default", DEFAULT_SITE_ID, "生成站点草稿并关联已审核商品"],
    ]);

    const second = runWorkflow(first, "readiness");
    expect(second.runs[0]?.createdTasks).toBe(0);
    expect(second.runs[0]?.dedupedCount).toBe(1);
    expect(readiness(second)).toHaveLength(1);

    const fixed = structuredClone(second);
    fixed.site = { ...fixed.site, generated: true };
    expect(
      readiness(autoResolveTasks(fixed).state).filter((t) => t.state !== "done"),
    ).toHaveLength(0);

    // sites: [] is not a pure v1 state, but it emits the same canonical key.
    const empty = runWorkflow({ ...v1, sites: [] }, "readiness");
    expect(readiness(empty).map((t) => [t.dedupeKey, t.linkedSiteId])).toEqual([
      ["readiness:site:site-default", DEFAULT_SITE_ID],
    ]);
  });
});
