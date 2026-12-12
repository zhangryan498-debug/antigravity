export function listingBlockers(archived: boolean, generated: boolean, readyCount: number, releaseCount: number, vetoed: boolean) {
  const blockers: string[] = [];
  if (archived) blockers.push("ARCHIVED");
  if (!generated) blockers.push("DRAFT_NOT_GENERATED");
  if (!readyCount) blockers.push("NO_READY_PRODUCT");
  if (!releaseCount) blockers.push("NO_SAVED_RELEASE");
  if (vetoed) blockers.push("SOURCE_BLOCKED");
  return blockers;
}
