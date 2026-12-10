import { describe, expect, it } from "vitest";
import { createSeed } from "./seed";
import { approveProduct, generateSite, updateProduct } from "./store";
import * as store from "./store";
import * as releaseHistory from "./releaseHistory";
import {
  enforceReleaseStorageLimits,
  LOCAL_STORAGE_BUDGET_UNITS,
  RELEASES_STORAGE_LIMIT,
  restoreRelease,
} from "./releaseHistory";
import type { Release, StudioState } from "./model";

// U-01: cloud history must never be trimmed (server requires the stored list
// to be an unchanged SUFFIX of the uploaded newest-first list).

function readyFixture(): StudioState {
  let state = createSeed();
  const shirt = state.products.find((p) => p.id === "p-shirt")!;
  state = updateProduct(state, "p-shirt", {
    name: shirt.name,
    sku: shirt.sku,
    category: shirt.category,
    priceCents: shirt.priceCents,
    stock: shirt.stock,
    description: "亚麻透气衬衫，适合日常穿搭。",
    seoTitle: "Noma Linen Shirt | 日常亚麻衬衫",
  });
  state = approveProduct(state, "p-shirt");
  state = approveProduct(state, "p-ceramic");
  return generateSite(state, {
    ...state.site,
    brand: "NOMA",
    productIds: state.products.map((p) => p.id),
  });
}

/** 60 existing releases, newest-first (v60 … v1), built without any trimming. */
function withSixtyReleases(): StudioState {
  const state = readyFixture();
  const ready = state.products.filter((p) => p.status === "ready");
  const releases: Release[] = [];
  for (let v = 60; v >= 1; v -= 1) {
    releases.push({
      id: `release-existing-${v}`,
      version: v,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, v)).toISOString(),
      site: JSON.parse(JSON.stringify(state.site)),
      products: JSON.parse(JSON.stringify(ready)),
    });
  }
  return { ...state, releases };
}

function prependNewRelease(state: StudioState): StudioState {
  const next: StudioState = JSON.parse(JSON.stringify(state));
  next.releases.unshift({
    id: "release-new-61",
    version: 61,
    createdAt: "2026-12-02T00:00:00.000Z",
    site: JSON.parse(JSON.stringify(next.site)),
    products: [],
  });
  return next;
}

describe("U-01 cloud release history is never trimmed", () => {
  it("cloud: 60 releases + 1 new publish keeps all 60 as the suffix, new one at index 0", () => {
    const before = withSixtyReleases();
    const res = enforceReleaseStorageLimits(
      prependNewRelease(before),
      RELEASES_STORAGE_LIMIT,
      LOCAL_STORAGE_BUDGET_UNITS,
      { mode: "cloud" },
    );
    expect(res.state.releases).toHaveLength(61);
    expect(res.state.releases[0].id).toBe("release-new-61");
    expect(res.state.releases.slice(1)).toEqual(before.releases);
    expect(res.trimmedTotal).toBe(0);
  });

  it("cloud: restoring with 60 releases keeps all 60 unchanged as the suffix", () => {
    const before = withSixtyReleases();
    const res = restoreRelease(before, "release-existing-30", "cloud");
    expect(res.state.releases).toHaveLength(61);
    expect(res.newVersion).toBe(61);
    expect(res.state.releases[0].version).toBe(61);
    expect(res.state.releases.slice(1)).toEqual(before.releases);
  });

  it("cloud: over the byte budget drops nothing and reports a save failure", () => {
    const before = withSixtyReleases();
    const res = enforceReleaseStorageLimits(
      prependNewRelease(before),
      RELEASES_STORAGE_LIMIT,
      25_000,
      { mode: "cloud" },
    );
    expect(res.state.releases).toHaveLength(61);
    expect(res.state.releases.slice(1)).toEqual(before.releases);
    expect(res.trimmedByBytes).toBe(0);
    expect(res.overBudget).toBe(true);
    const outcome = releaseHistory.releaseSaveOutcome(res);
    expect(outcome).toEqual({
      ok: false,
      error: releaseHistory.CLOUD_HISTORY_OVER_BUDGET_ERROR,
    });
  });

  it("cloud: publishing through the store keeps history and reports outcome ok", () => {
    const before = withSixtyReleases();
    const { state, outcome } = store.createReleaseWithOutcome(before, "cloud");
    expect(outcome).toEqual({ ok: true });
    expect(state.releases).toHaveLength(61);
    expect(state.releases[0].version).toBe(61);
    expect(state.releases.slice(1)).toEqual(before.releases);
  });

  it("local: trimming is unchanged (count to 50, then bytes, newest kept)", () => {
    const before = withSixtyReleases();
    const byCount = enforceReleaseStorageLimits(prependNewRelease(before));
    expect(byCount.state.releases).toHaveLength(RELEASES_STORAGE_LIMIT);
    expect(byCount.trimmedByCount).toBe(11);
    expect(byCount.state.releases[0].id).toBe("release-new-61");
    expect(byCount.state.releases[49].version).toBe(12);

    const byBytes = enforceReleaseStorageLimits(
      prependNewRelease(before),
      RELEASES_STORAGE_LIMIT,
      25_000,
    );
    expect(byBytes.trimmedByBytes).toBeGreaterThan(0);
    expect(byBytes.state.releases[0].id).toBe("release-new-61");

    const viaStore = store.createRelease(before);
    expect(viaStore.releases).toHaveLength(RELEASES_STORAGE_LIMIT);
    expect(viaStore.releases[0].version).toBe(61);

    const restored = restoreRelease(before, "release-existing-30");
    expect(restored.state.releases).toHaveLength(RELEASES_STORAGE_LIMIT);
    expect(restored.trimmedByCount).toBe(11);
  });
});
