import type { Repository } from "../../db/repository.js";

export function createListingTick(repo: Pick<Repository, "listListingSourceTenants" | "reconcileStoredListing">) {
  let lastQuarter: number | undefined;
  let running = false;
  const pending = new Set<string>();

  return async function tick(now = Date.now()) {
    if (running) return;
    running = true;
    try {
      const quarter = Math.floor(now / (15 * 60_000));
      if (lastQuarter === undefined || quarter > lastQuarter) {
        for (const id of await repo.listListingSourceTenants()) pending.add(id);
        lastQuarter = quarter;
      }
      for (const id of pending) {
        try {
          await repo.reconcileStoredListing(id);
          pending.delete(id);
        } catch (error) {
          console.error("[Listing scheduler] tenant reconciliation failed", id, error);
        }
      }
    } catch (error) {
      console.error("[Listing scheduler] tenant scan failed", error);
    } finally {
      running = false;
    }
  };
}
