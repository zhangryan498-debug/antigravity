export function listingBlockers(archived: boolean, generated: boolean, readyCount: number, releaseCount: number, vetoed: boolean) {
  const blockers: string[] = [];
  if (archived) blockers.push("ARCHIVED");
  if (!generated) blockers.push("DRAFT_NOT_GENERATED");
  if (!readyCount) blockers.push("NO_READY_PRODUCT");
  if (!releaseCount) blockers.push("NO_SAVED_RELEASE");
  if (vetoed) blockers.push("SOURCE_BLOCKED");
  return blockers;
}

export function reconcileListing(state: unknown, source: unknown, automatic: unknown, listedAt: string | null, blockers: string[], now: string) {
  const manual = source === "manual" || (source == null && automatic != null && !automatic);
  if (manual || source === "auto" || state === "delisted" || (state === "listed" && blockers.length)) {
    return {state:"delisted", source:manual ? "manual" : "auto", automatic:false,
      reason:manual ? "MANUAL_HOLD" : blockers[0] ?? "RELIST_REQUIRED", listedAt:null};
  }
  if (blockers.length) return {state:"unlisted",source:null,automatic:true,reason:blockers[0],listedAt:null};
  return {state:"listed",source:null,automatic:true,reason:null,listedAt:state === "listed" && listedAt ? listedAt : now};
}
