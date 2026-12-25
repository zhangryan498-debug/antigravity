import { vi } from "vitest";
import { CloudApiError, hostedSite, hostedRevocations, type CloudSession } from "./cloudClient";
import { CloudRequestGuard, SiteRequestFence, StaleCloudResponseError } from "./cloudRequestGuard";
import { expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import * as h from "./hostedPublishing";

// Independent snapshot of contracts.ts @ b7b609bb:721, 743-787.
// HostedDomain 743, HostedEnvironment 750, HostedJob 761, RevocationTarget 765,
// HostedRevocation 766, RollbackPreview 769, hostingErrors 775.
type HostingEnvironment = "preview" | "production";
type HostedDomain = {
  id:string; environment:HostingEnvironment; kind:"custom"; hostname:string; isPrimary:boolean; domainGeneration:number;
  status:"pending_ownership"|"verified_ownership"|"tls_pending"|"ready"|"failed"|"suspended"|"retired";
  ownershipVerifiedAt:string|null; tlsVerifiedAt:string|null; lastCheckedAt:string|null; expiresAt:string|null;
  challengeExpiresAt:string|null; lastErrorCode:string|null; proofReady:boolean; dnsVerified:boolean;
  challengeInstructions:{type:"TXT";name:string}|null;
};
type HostedEnvironment = {
  environment:HostingEnvironment; generation:number; status:"empty"|"live"|"degraded"|"unpublished";
  currentReleaseId:string|null; activeDomainBindingId:string|null; activeDomainGeneration:number|null;
  activeBundleKey:string|null; activeContentManifestSha256:string|null; activatedAt:string|null;
  activeHostname:string|null; primaryHostname:string|null; primaryProofReady:boolean; activeProofReady:boolean;
  measuredHealth:{
    status:"unobserved"|"unknown"|"healthy"|"degraded"|"stale";
    source:"none"|"pre_commit_probe"|"post_commit_monitor"|"domain_monitor";
    checkedAt:string|null; freshUntil:string|null; generationChecked:number|null; detailCode:string|null;
  };
};
type HostedJob = {
  jobId:string; targetId:string; stage:string; attempt:number; traceId:string;
  status:"queued"|"running"|"failed"|"succeeded"|"dead_letter"; safeErrorCode:string|null;
};
type RevocationTarget = {targetKind:"asset"|"product"|"release"; targetId:string};
type HostedRevocation = RevocationTarget & {
  revocationId:string; siteId:string|null; reason:string; revokedBy:string; revokedAt:string;
};
type RollbackPreview = {
  currentProductionGeneration:number; incumbentReleaseId:string|null; targetReleaseId:string;
  withdrawnProductIds:string[]; revokedTargets:RevocationTarget[]; withdrawalPolicy:"8b-Permissive-Withdrawal";
  eligible:boolean; rollbackPreviewDigest:string;
  diff:{added:string[]; modified:string[]; unchanged:string[]; removed:string[]};
};
const hostingErrors = {
  SITE_NOT_FOUND:404, JOB_NOT_FOUND:404, DOMAIN_NOT_FOUND:404, RELEASE_NOT_FOUND:404, ASSET_NOT_FOUND:404,
  PERMISSION_DENIED:403, SEPARATION_OF_DUTIES_REQUIRED:403, IDEMPOTENCY_KEY_REQUIRED:400,
  IDEMPOTENCY_KEY_CONFLICT:409, VERSION_CONFLICT:409, APPROVAL_STALE_DOMAIN:409, APPROVAL_STALE_POLICY:409,
  DOMAIN_PROOF_EXPIRED:409, DOMAIN_PROOF_SUSPENDED:409, DOMAIN_NOT_READY:409, DOMAIN_DNS_MISMATCH:409,
  DOMAIN_ENVIRONMENT_MISMATCH:409, DOMAIN_RETIRE_FORBIDDEN_PRIMARY_OR_ACTIVE:409, DOMAIN_ALREADY_RETIRED:409,
  HOSTNAME_IN_USE:409, DOMAIN_SLOT_OCCUPIED:409, LIVE_RELEASE_HOST_MISMATCH:409, SITE_HOSTING_ACTIVE:409,
  ROLLBACK_WITHDRAWAL_DISCLOSURE_STALE:409, INVALID_STATE:409, PAYLOAD_TOO_LARGE:413,
  PLATFORM_MANAGED_DOMAIN_UNSUPPORTED_FOR_STUDIO_HOSTING:422, PREVIEW_DOMAIN_NOT_READY:422,
  PRODUCTION_DOMAIN_NOT_READY:422, RELEASE_CHECK_FAILED:422, RELEASE_MEDIA_MISSING:422,
  ROLLBACK_CONTAINS_REVOKED_CONTENT:422, RELEASE_CONTAINS_REVOKED_CONTENT:422, VALIDATION_FAILED:422,
  RATE_LIMITED:429, ADAPTER_UNAVAILABLE:503,
} as const;

it("matches the frozen contracts in both directions", () => {
  expectTypeOf<z.infer<typeof h.hostedDomainSchema>>().toEqualTypeOf<HostedDomain>();
  expectTypeOf<z.infer<typeof h.hostedEnvironmentSchema>>().toEqualTypeOf<HostedEnvironment>();
  expectTypeOf<z.infer<typeof h.hostedJobSchema>>().toEqualTypeOf<HostedJob>();
  expectTypeOf<z.infer<typeof h.revocationTargetSchema>>().toEqualTypeOf<RevocationTarget>();
  type Revocation = z.infer<typeof h.hostedRevocationSchema>;
  expectTypeOf<Revocation>().toExtend<HostedRevocation>();
  expectTypeOf<HostedRevocation>().toExtend<Revocation>();
  expectTypeOf<z.infer<typeof h.rollbackPreviewSchema>>().toEqualTypeOf<RollbackPreview>();
  expectTypeOf<z.infer<typeof h.hostingErrorCodeSchema>>().toEqualTypeOf<keyof typeof hostingErrors>();
  expect(h.hostingErrors).toEqual(hostingErrors);
  for (const code of Object.keys(hostingErrors)) {
    expect(h.hostingErrorSchema.parse({ error: { code, message: code } }).error.code).toBe(code);
  }
});

const sha = "ab".repeat(32);
const domain = {
  id: "d", environment: "preview", kind: "custom", hostname: "shop.merchant.org",
  isPrimary: false, domainGeneration: 1, status: "pending_ownership",
  ownershipVerifiedAt: null, tlsVerifiedAt: null, lastCheckedAt: null, expiresAt: null,
  challengeExpiresAt: null, lastErrorCode: null, proofReady: false, dnsVerified: false,
  challengeInstructions: { type: "TXT", name: "_businesshub.shop.merchant.org" },
};
const health = {
  status: "unobserved", source: "none", checkedAt: null, freshUntil: null, generationChecked: null, detailCode: null,
};
const env = {
  environment: "preview", generation: 0, status: "empty", currentReleaseId: null, activeDomainBindingId: null,
  activeDomainGeneration: null, activeBundleKey: null, activeContentManifestSha256: null, activatedAt: null,
  activeHostname: null, primaryHostname: null, primaryProofReady: false, activeProofReady: false, measuredHealth: health,
};
const incumbent = {
  environment: "preview", expectedEnvironmentGeneration: 0,
  expectedIncumbentPrimaryId: null, expectedIncumbentPrimaryGeneration: 0,
};
const target = { targetKind: "product", targetId: "p" };
const reason = "withdraw";
const revocation = { ...target, reason, siteId: null, revocationId: "r", revokedBy: "u", revokedAt: "2026-12-16T00:00:00Z" };
const consent = { consentConfirmed: true, productId: "p", mediaRefId: "m", sourceRevision: 1, inputSha256: sha } as const;
const base = { expectedBaseGeneration: 0, expectedBaseReleaseId: null };
const bundle = { bundleKey: sha, contentManifestSha256: sha };
const submit = { expectedReleaseVersion: 1, ...bundle };
const production = { expectedProductionGeneration: 1, expectedPreviousReleaseId: "previous" };
const rollback = { ...production, confirmedWithdrawnProductIds: ["a", "b"], rollbackPreviewDigest: sha, reason };
const accepted = { jobId: "j", targetId: "t", statusPath: "/jobs/j" };
const preflight = { omissions: ["p"], warnings: ["EMPTY_CATALOG"], blockingCodes: [] };
const capture = {
  preflight, diffSummary: { added: 1, modified: 0, removed: 1, unchanged: 0 },
  id: "t", releaseNumber: 1, version: 1, baseReleaseId: null, baseGeneration: 0, canonicalHost: domain.hostname,
  canonicalDomainEnvironment: "preview", canonicalDomainBindingId: "d", previewOnlyHost: true, ...bundle,
};

const row = {
  ...capture, sourceWorkspaceRevision: 1, sourceSiteRevision: 1, approvedDomainBindingId: null,
  approvedDomainGeneration: null, approvedPolicyVersion: null, status: "draft", jobId: null, kind: "standard",
  createdBy: "u", submittedBy: null, approvedBy: null, rejectedBy: null, publishedBy: null,
  checks: [{ jobId: "j", attempt: 1, checkName: "release_attempt", checkStage: "stage", passed: true, detailCode: null }],
};
const submitted = { id: "t", version: 2, status: "awaiting_review", selfApproved: false, approvalDigest: null };
const unverified = {
  validationState: "reserved", productId: "p", mediaRefId: "m", inputSha256: sha,
  sanitizedSha256: null, measuredMime: null, width: null, height: null, bytes: null,
};
const failureTask = {
  siteId: "s x", releaseId: "r2", status: "open", failedAtProductionGeneration: 2,
  safeErrorCode: "RELEASE_CHECK_FAILED", createdAt: "2026-12-16T00:00:00Z",
};

const unpublished = { environment: "production", generation: 2, status: "unpublished", releaseId: "r" };

const valid = {
  hostedFailureTaskSchema: failureTask,
  failureTasksSchema: { tasks: [failureTask] },
  hostedAssetStatusSchema: unverified,
  releaseTransitionSchema: submitted,
  releaseFieldsSchema: row,
  releaseDetailSchema: row,
  releasesSchema: { releases: [row], nextCursor: null },
  releaseDiffSchema: { baseReleaseId: null, ...preflight, items: [], nextCursor: null },
  previewAccessTokenSchema: { token: "x".repeat(43) },
  hostedDomainSchema: domain,
  domainsSchema: { domains: [domain] },
  hostedEnvironmentSchema: env,
  environmentsSchema: { environments: [env, { ...env, environment: "production" }] },
  hostedJobSchema: { jobId: "j", targetId: "d", stage: "queued", status: "queued", attempt: 0, traceId: "t", safeErrorCode: null },
  revocationTargetSchema: target,
  hostedRevocationSchema: revocation,
  revocationsSchema: { revocations: [revocation], nextCursor: null },
  rollbackPreviewSchema: {
    currentProductionGeneration: 1, incumbentReleaseId: null, targetReleaseId: "t", withdrawnProductIds: ["a"],
    revokedTargets: [target], withdrawalPolicy: "8b-Permissive-Withdrawal", eligible: false, rollbackPreviewDigest: sha,
    diff: { added: ["p"], modified: [], unchanged: [], removed: [] },
  },
  hostingErrorCodeSchema: "VERSION_CONFLICT",
  hostingErrorSchema: { error: { code: "DOMAIN_NOT_READY", message: "DOMAIN_NOT_READY" } },
  registerDomainSchema: { ...incumbent, hostname: domain.hostname },
  promoteDomainSchema: { ...incumbent, expectedDomainGeneration: 1 },
  versionedDomainSchema: { environment: "production", expectedDomainGeneration: 1 },
  hostingRevocationSchema: { ...target, reason },
  domainGenerationSchema: 1,
  revocationLimitSchema: "50",
  revocationCursorSchema: "af672ee7-66b9-4f3e-b276-a3fb69bba2b6",
  assetConsentSchema: consent,
  captureSchema: { ...base, expectedWorkspaceRevision: 1, expectedSiteRevision: 1, assetUploadIds: ["u"] },
  releaseQuerySchema: { cursor: "opaque", limit: 50 },
  previewAccessSchema: { expectedPreviewGeneration: 0 },
  previewSchema: { expectedPreviewGeneration: 0, expectedPreviewReleaseId: null, expectedReleaseVersion: 1 },
  submitSchema: submit,
  approveSchema: { ...submit, ...base, expectedDomainBindingId: "d", expectedDomainGeneration: 1, expectedPolicyVersion: h.HOSTED_ACTIVE_POLICY_VERSION },
  // Prospective /reject request per locked section 5.2, pending M3-06b Slice 2.
  rejectSchema: { expectedReleaseVersion: 1, reason },
  publishSchema: { ...production, expectedReleaseVersion: 2, reason, approvalDigest: sha },
  rollbackSchema: rollback,
  unpublishSchema: { expectedGeneration: 1, expectedPreviousReleaseId: "r", reason },
  unpublishResponseSchema: unpublished,
  jobAcceptedSchema: accepted,
  rollbackAcceptedSchema: { releaseId: "r", releaseNumber: 2, version: 1, jobId: "j", statusPath: "/jobs/j" },
  captureFieldsSchema: capture,
} satisfies Record<Extract<keyof typeof h, `${string}Schema`>, unknown>;

it.each(Object.keys(valid) as (keyof typeof valid)[])("%s accepts its fixture and rejects extra fields", name => {
  const value = valid[name];
  expect(h[name].safeParse(value).success).toBe(true);
  if (typeof value === "object") expect(h[name].safeParse({ ...value, extra: true }).success).toBe(false);
});

it.each(["healthy", "unknown", "unobserved", "stale", "degraded"])("accepts health %s", status => {
  expect(h.hostedEnvironmentSchema.parse({ ...env, measuredHealth: { ...health, status } }).measuredHealth.status).toBe(status);
});

it("preserves M3-03 normalization and optional If-Match body semantics", () => {
  expect(h.registerDomainSchema.parse({ ...incumbent, hostname: " SHOP.MERCHANT.ORG " }).hostname).toBe(domain.hostname);
  expect(h.versionedDomainSchema.parse({ environment: "preview" })).toEqual({ environment: "preview" });
  expect(h.hostingRevocationSchema.parse({ ...target, reason: " withdraw " })).toEqual({ ...target, siteId: null, reason });
  expect(h.revocationLimitSchema.parse("50")).toBe(50);
});

it("rejects invalid enums, nulls, omissions and nested extras", () => {
  expect(h.hostedDomainSchema.safeParse({ ...domain, kind: "managed" }).success).toBe(false);
  expect(h.hostedEnvironmentSchema.safeParse({ ...env, activeProofReady: null }).success).toBe(false);
  expect(h.hostedEnvironmentSchema.safeParse({ ...env, measuredHealth: { ...health, extra: 1 } }).success).toBe(false);
  expect(h.environmentsSchema.safeParse({ environments: [env, env] }).success).toBe(false);
  expect(h.registerDomainSchema.safeParse(incumbent).success).toBe(false);
  expect(h.hostingErrorCodeSchema.safeParse("OTHER").success).toBe(false);
  expect(h.captureFieldsSchema.safeParse({ ...capture, previewOnlyHost: false }).success).toBe(false);
  expect(h.releaseQuerySchema.safeParse({ limit: 51 }).success).toBe(false);
  expect(h.releaseQuerySchema.safeParse({ limit: 0 }).success).toBe(false);
});

it("rejects targetId in the rollback receipt", () => {
  expect(h.rollbackAcceptedSchema.safeParse({ ...valid.rollbackAcceptedSchema, targetId: "t" }).success).toBe(false);
});

it("rejects a rollback receipt with version 2", () => {
  expect(h.rollbackAcceptedSchema.safeParse({ ...valid.rollbackAcceptedSchema, version: 2 }).success).toBe(false);
});

it("requires a sorted withdrawal disclosure and a 64-hex digest", () => {
  expect(h.rollbackSchema.safeParse({ ...rollback, confirmedWithdrawnProductIds: ["b", "a"] }).success).toBe(false);
  for (const rollbackPreviewDigest of [sha.slice(1), sha + "0", "g".repeat(64)]) {
    expect(h.rollbackSchema.safeParse({ ...rollback, rollbackPreviewDigest }).success).toBe(false);
    expect(h.rollbackPreviewSchema.safeParse({ ...valid.rollbackPreviewSchema, rollbackPreviewDigest }).success).toBe(false);
  }
});

it("builds stable keys and validates preconditions and explicit consent", () => {
  expect(h.buildIdempotencyKey("a/b")).toBe("hosting:a%2Fb");
  expect(h.buildIdempotencyKey("a/b")).toBe(h.buildIdempotencyKey("a/b"));
  expect(() => h.buildIdempotencyKey("  ")).toThrow();
  expect(h.environmentPrecondition(0)).toEqual({ expectedEnvironmentGeneration: 0 });
  expect(h.domainPrecondition(1)).toEqual({ expectedDomainGeneration: 1 });
  expect(() => h.domainPrecondition(0)).toThrow();
  for (const n of [-1, 1.2, NaN]) {
    expect(() => h.environmentPrecondition(n)).toThrow();
    expect(() => h.domainPrecondition(n)).toThrow();
  }
  expect(h.buildAssetConsent(consent)).toEqual(consent);
  expect(h.assetConsentSchema.safeParse({ ...consent, consentConfirmed: false }).success).toBe(false);
});

it("keeps hosted DTOs free of browser storage and network calls", async () => {
  const fsModule = "node:fs";
  const { readFileSync } = await import(fsModule);
  const source: string = readFileSync(new URL("./hostedPublishing.ts", import.meta.url), "utf8");
  expect(source).not.toMatch(/(?:local|session)storage|indexeddb|\bfetch\b/i);
});

const session: CloudSession = {
  token: "demo", role: "owner", permissions: [],
  user: { id: "u", email: "", displayName: "" },
  tenant: { id: "a/b", name: "", slug: "", dailyBudgetUsdMicros: 0, aiCircuitOpen: false },
};
const tenant = "/api/v1/tenants/a%2Fb";
const root = tenant + "/sites/s%20x/hosting";
const key = "intent 1";

function stub(response: unknown, status = 200) {
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json(response, { status }));
  const site = hostedSite(session, "s x", { fetchImpl });
  const registry = hostedRevocations(session, { fetchImpl });
  function check(path: string, body?: object) {
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(path);
    expect(init?.method).toBe(body ? "POST" : "GET");
    expect(init?.headers).toEqual({
      Authorization: "Bearer demo",
      ...(body && { "Idempotency-Key": "hosting:intent%201", "Content-Type": "application/json" }),
    });
    expect(init?.body ? JSON.parse(String(init.body)) : undefined).toEqual(body);
  }
  return { site, registry, check, fetchImpl };
}

it("GETs empty and populated open failure tasks", async () => {
  const first = { ...failureTask, releaseId: "r1", failedAtProductionGeneration: 0 };
  for (const tasks of [[], [first, failureTask]]) {
    const read = stub({ tasks });
    expect(await read.site.failureTasks()).toEqual({ tasks });
    read.check(root + "/failure-tasks");
  }
});

it.each([
  ["missing tasks", {}],
  ["non-array tasks", { tasks: failureTask }],
  ["extra envelope field", { tasks: [], nextCursor: null }],
  ["extra task field", { tasks: [{ ...failureTask, dedupeKey: "internal" }] }],
  ["resolved status", { tasks: [{ ...failureTask, status: "resolved" }] }],
  ["missing release ID", { tasks: [{ ...failureTask, releaseId: undefined }] }],
  ["negative generation", { tasks: [{ ...failureTask, failedAtProductionGeneration: -1 }] }],
  ["fractional generation", { tasks: [{ ...failureTask, failedAtProductionGeneration: 1.5 }] }],
  ["empty error code", { tasks: [{ ...failureTask, safeErrorCode: "" }] }],
  ["null timestamp", { tasks: [{ ...failureTask, createdAt: null }] }],
  ["wrong site", { tasks: [failureTask, { ...failureTask, siteId: "sibling", releaseId: "r3" }] }],
] as const)("rejects failure tasks with %s", async (_, response) => {
  const read = stub(response);
  await expect(read.site.failureTasks()).rejects.toThrow();
  read.check(root + "/failure-tasks");
});

it("isolates failure tasks across tenants and sites", async () => {
  const otherSession = { ...session, tenant: { ...session.tenant, id: "other" } };
  const otherTask = { ...failureTask, releaseId: "other-release" };
  const siblingTask = { ...failureTask, siteId: "sibling", releaseId: "sibling-release" };
  const current = stub({ tasks: [failureTask] });
  const other = stub({ tasks: [otherTask] });
  const sibling = stub({ tasks: [siblingTask] });
  const results = await Promise.all([
    current.site.failureTasks(),
    hostedSite(otherSession, "s x", { fetchImpl: other.fetchImpl }).failureTasks(),
    hostedSite(session, "sibling", { fetchImpl: sibling.fetchImpl }).failureTasks(),
  ]);
  expect(results).toEqual([{ tasks: [failureTask] }, { tasks: [otherTask] }, { tasks: [siblingTask] }]);
  current.check(root + "/failure-tasks");
  other.check("/api/v1/tenants/other/sites/s%20x/hosting/failure-tasks");
  sibling.check(tenant + "/sites/sibling/hosting/failure-tasks");
});

it("requests scoped reads and keeps the revocation cursor opaque", async () => {
  const e = stub(valid.environmentsSchema);
  expect(await e.site.environments()).toEqual(valid.environmentsSchema);
  e.check(root + "/environments");
  const d = stub(valid.domainsSchema);
  expect(await d.site.domains()).toEqual(valid.domainsSchema);
  d.check(root + "/domains");
  const j = stub(valid.hostedJobSchema);
  expect(await j.site.job("j/1")).toEqual(valid.hostedJobSchema);
  j.check(root + "/jobs/j%2F1");
  const p = stub(valid.rollbackPreviewSchema);
  expect(await p.site.rollbackPreview("t")).toEqual(valid.rollbackPreviewSchema);
  p.check(root + "/releases/t/rollback-preview");
  const r = stub(valid.revocationsSchema);
  expect(await r.registry.list({ siteId: "s x", limit: 2, cursor: "YWJj" })).toEqual(valid.revocationsSchema);
  r.check(tenant + "/hosting/revocations?siteId=s+x&cursor=YWJj&limit=2");
  const write = stub(revocation, 201);
  expect(await write.registry.revoke(key, { targetKind: "product", targetId: "p", reason })).toEqual(revocation);
  write.check(tenant + "/hosting/revocations", { ...target, reason, siteId: null });
});

it("sends domain generations, incumbent, environment and stable keys", async () => {
  const reg = stub(domain, 201);
  await reg.site.register(key, h.registerDomainSchema.parse(valid.registerDomainSchema));
  reg.check(root + "/domains", valid.registerDomainSchema);
  const promote = stub(domain);
  await promote.site.promote("d", key, h.promoteDomainSchema.parse(valid.promoteDomainSchema));
  promote.check(root + "/domains/d/promote", valid.promoteDomainSchema);
  const version = { environment: "preview", expectedDomainGeneration: 1 } as const;
  const verify = stub(accepted, 202);
  await verify.site.verify("d", key, version);
  verify.check(root + "/domains/d/verify", version);
  const retire = stub(domain);
  await retire.site.retire("d", key, version);
  retire.check(root + "/domains/d/retire", version);
});

it("preserves capture and detail fields and limits digest visibility", async () => {
  const c = stub(capture, 201);
  expect(await c.site.capture(key, valid.captureSchema)).toStrictEqual(capture);
  c.check(root + "/releases", valid.captureSchema);
  await expect(stub({ ...capture, approvalDigest: sha }, 201).site.capture(key, valid.captureSchema)).rejects.toThrow();
  const approved = { ...row, status: "approved", approvedBy: "u", approvedPolicyVersion: h.HOSTED_ACTIVE_POLICY_VERSION };
  // Server omits the digest for callers without hosting:publish.
  for (const detail of [row, approved, { ...approved, approvalDigest: sha }]) {
    const d = stub(detail);
    expect(await d.site.detail("t")).toStrictEqual(detail);
    d.check(root + "/releases/t");
  }
  await expect(stub({ ...row, approvalDigest: sha }).site.detail("t")).rejects.toThrow();
  await expect(stub({ ...approved, approvalDigest: sha.toUpperCase() }).site.detail("t")).rejects.toThrow();
  await expect(stub({ ...row, version: 0 }).site.detail("t")).rejects.toThrow();
  await expect(stub({ releases: [{ ...approved, approvalDigest: sha }], nextCursor: null }).site.releases()).rejects.toThrow();
});

it("continues release and diff cursors through terminal null", async () => {
  const list = stub({ releases: [row], nextCursor: "Mg" });
  const page = await list.site.releases({ limit: 1 });
  expect(page.releases).toStrictEqual([row]);
  list.check(root + "/releases?limit=1");
  const last = stub(valid.releasesSchema);
  expect((await last.site.releases({ cursor: page.nextCursor! })).nextCursor).toBeNull();
  last.check(root + "/releases?cursor=Mg");
  const item = { itemKind: "product", stableItemId: "p", changeType: "removed", ordinal: 0, outputPath: null };
  const response = { ...valid.releaseDiffSchema, items: [item], nextCursor: "MA" };
  const diff = stub(response);
  const first = await diff.site.diff("t", { limit: 1 });
  expect(first).toStrictEqual(response);
  diff.check(root + "/releases/t/diff?limit=1");
  const end = stub(valid.releaseDiffSchema);
  expect((await end.site.diff("t", { cursor: first.nextCursor! })).nextCursor).toBeNull();
  end.check(root + "/releases/t/diff?cursor=MA");
  await expect(end.site.diff("t", { limit: 51 })).rejects.toThrow();
  await expect(end.site.releases({ limit: 0 })).rejects.toThrow();
  expect(end.fetchImpl).toHaveBeenCalledOnce();
});

it("issues preview access without an idempotency key for a distinct preview host", async () => {
  const detail = await stub({ ...row, canonicalHost: "live.example.test", canonicalDomainEnvironment: "production",
    previewOnlyHost: false }).site.detail("t");
  const destination = { ...domain, hostname: "preview.example.test", environment: "preview", isPrimary: true, proofReady: true };
  const { domains } = await stub({ domains: [destination] }).site.domains();
  expect(domains[0].hostname).toBe("preview.example.test");
  expect(domains[0].hostname).not.toBe(detail.canonicalHost);
  const access = stub(valid.previewAccessTokenSchema, 201);
  expect(await access.site.previewAccess(detail.id, { expectedPreviewGeneration: 2 })).toEqual(valid.previewAccessTokenSchema);
  const [url, init] = access.fetchImpl.mock.calls[0];
  expect(url).toBe(root + "/releases/t/preview-access");
  expect(init?.method).toBe("POST");
  expect(new Headers(init?.headers).has("Idempotency-Key")).toBe(false);
  expect(JSON.parse(String(init?.body))).toEqual({ expectedPreviewGeneration: 2 });
  await expect(access.site.previewAccess("t", { expectedPreviewGeneration: -1 })).rejects.toThrow();
  expect(access.fetchImpl).toHaveBeenCalledOnce();
});

it("validates release transitions and sends exact preconditions", async () => {
  const path = root + "/releases/t/";
  const preview = stub(accepted, 202);
  await preview.site.preview("t", key, valid.previewSchema);
  preview.check(path + "preview", valid.previewSchema);
  const s = stub(submitted);
  expect(await s.site.submit("t", key, submit)).toStrictEqual(submitted);
  s.check(path + "submit", submit);
  const initial = await stub({ ...row, canonicalDomainEnvironment: "production", previewOnlyHost: false, status: submitted.status, version: submitted.version }).site.detail("t");
  expect(initial.approvedPolicyVersion).toBeNull();
  const input = { ...valid.approveSchema, expectedReleaseVersion: initial.version };
  const approved = { ...submitted, version: 3, status: "approved", selfApproved: true, approvalDigest: sha };
  const a = stub(approved);
  expect(await a.site.approve("t", key, input)).toStrictEqual(approved);
  a.check(path + "approve", { ...input, expectedPolicyVersion: "m3-r8" });
  const stale = stub({ error: { code: "APPROVAL_STALE_POLICY", message: "stale" } }, 409);
  await expect(stale.site.approve("t", key, { ...input, expectedPolicyVersion: "obsolete" }))
    .rejects.toMatchObject({ statusCode: 409, code: "APPROVAL_STALE_POLICY" });
  await expect(stub(row).site.submit("t", key, submit)).rejects.toThrow();
  await expect(stub({ ...approved, approvalDigest: sha.toUpperCase() }).site.approve("t", key, input)).rejects.toThrow();
  const pub = stub(accepted, 202);
  await pub.site.publish("t", key, valid.publishSchema);
  pub.check(path + "publish", valid.publishSchema);
  const back = stub(valid.rollbackAcceptedSchema, 202);
  expect(await back.site.rollback("t", key, rollback)).toEqual(valid.rollbackAcceptedSchema);
  back.check(path + "rollback", rollback);
});

it.each(["production", "preview"] as const)("returns the %s unpublish receipt", async environment => {
  const receipt = { ...unpublished, environment };
  expect(h.unpublishResponseSchema.parse(receipt)).toStrictEqual(receipt);
  const u = stub(receipt);
  expect(await u.site.unpublish(environment, key, valid.unpublishSchema)).toStrictEqual(receipt);
  u.check(root + "/environments/" + environment + "/unpublish", valid.unpublishSchema);
});

it.each([
  ["extra field", { ...unpublished, extra: true }],
  ["full environment", env],
  ...Object.keys(unpublished).map(field => [
    "missing " + field, Object.fromEntries(Object.entries(unpublished).filter(([name]) => name !== field)),
  ] as const),
  ...["live", "empty", "degraded"].map(status => ["status " + status, { ...unpublished, status }] as const),
  ["invalid environment", { ...unpublished, environment: "staging" }],
  ["negative generation", { ...unpublished, generation: -1 }],
  ["fractional generation", { ...unpublished, generation: 1.5 }],
  ["empty releaseId", { ...unpublished, releaseId: "" }],
  ["null releaseId", { ...unpublished, releaseId: null }],
] as const)("rejects unpublish response with %s", async (_, response) => {
  expect(h.unpublishResponseSchema.safeParse(response).success).toBe(false);
  await expect(stub(response).site.unpublish("production", key, valid.unpublishSchema)).rejects.toThrow();
});

it("prospective /reject parses draft transition per section 5.2 pending M3-06b Slice 2", async () => {
  const draft = { ...submitted, version: 3, status: "draft" };
  const r = stub(draft);
  const input = { ...valid.rejectSchema, expectedReleaseVersion: 2 };
  expect(await r.site.reject("t", key, input)).toStrictEqual(draft);
  r.check(root + "/releases/t/reject", input);
});

// Same-origin only. Cross-origin X-Asset-Metadata is outside the current CORS allowlist.
it.each(h.assetContentType.options)("uploads raw %s and follows target and job separately", async contentType => {
  const payload = new Uint8Array([0, 255, 42]);
  const upload = stub(accepted, 202);
  const receipt = await upload.site.uploadAsset(key, consent, payload, contentType);
  const [url, init] = upload.fetchImpl.mock.calls[0];
  expect(url).toBe(root + "/assets");
  expect(init?.method).toBe("POST");
  expect(init?.body).toBe(payload);
  const headers = new Headers(init?.headers);
  expect(headers.get("Content-Type")).toBe(contentType);
  expect(headers.get("Idempotency-Key")).toBe("hosting:intent%201");
  expect(JSON.parse(headers.get("X-Asset-Metadata")!)).toEqual(consent);
  for (const validationState of ["reserved", "quarantined", "rejected", "abandoned"]) {
    const state = { ...unverified, validationState };
    const read = stub(state);
    expect(await read.site.asset(receipt.targetId)).toStrictEqual(state);
    read.check(root + "/assets/t");
  }
  const verified = { ...unverified, validationState: "verified", sanitizedSha256: sha,
    measuredMime: contentType, width: 1, height: 2, bytes: 3 };
  expect(await stub(verified).site.asset(receipt.targetId)).toStrictEqual(verified);
  const job = stub({ ...valid.hostedJobSchema, targetId: receipt.targetId });
  expect((await job.site.job(receipt.jobId)).targetId).toBe("t");
  job.check(root + "/jobs/j");
  await expect(upload.site.uploadAsset(key, { ...consent, inputSha256: sha.toUpperCase() }, payload, contentType))
    .rejects.toThrow();
  expect(upload.fetchImpl).toHaveBeenCalledOnce();
});

it("rejects unexpected preview and upload success statuses", async () => {
  await expect(stub(valid.previewAccessTokenSchema).site.previewAccess("t", valid.previewAccessSchema))
    .rejects.toBeInstanceOf(CloudApiError);
  await expect(stub(accepted).site.uploadAsset(key, consent, new Uint8Array([1]), "image/png"))
    .rejects.toBeInstanceOf(CloudApiError);
});

it("rejects invalid inputs before sending, rejects malformed responses and preserves cloud errors", async () => {
  const bad = stub({ ...valid.domainsSchema, extra: true });
  await expect(bad.site.retire("d", key, { environment: "preview", expectedDomainGeneration: 0 })).rejects.toThrow();
  await expect(bad.site.publish("t", " ", valid.publishSchema)).rejects.toThrow();
  await expect(bad.registry.list({ limit: 51 })).rejects.toThrow();
  expect(bad.fetchImpl).not.toHaveBeenCalled();
  await expect(bad.site.domains()).rejects.toThrow();
  await expect(stub(accepted).site.rollback("t", key, rollback)).rejects.toThrow();
  const malformed = stub({ ...valid.hostingErrorSchema, extra: true }, 409);
  await expect(malformed.site.domains()).rejects.toMatchObject({ name: "ZodError" });
  const validation = stub({ error: { code: "VALIDATION_FAILED", message: "invalid", issues: [] } }, 422);
  await expect(validation.site.domains()).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  const error = stub(valid.hostingErrorSchema, 409);
  await expect(error.site.domains()).rejects.toBeInstanceOf(CloudApiError);
  await expect(error.site.domains()).rejects.toMatchObject({ code: "DOMAIN_NOT_READY", statusCode: 409 });
});

for (const method of ["domains", "failureTasks", "previewAccess", "uploadAsset"] as const) {
  it.each(["siteId", "tenantId", "accountId", "logout"])(method + " discards stale responses after %s changes", async change => {
    const guard = new CloudRequestGuard(session);
    const scope = { siteId: "s", tenantId: session.tenant.id, accountId: session.user.id };
    const fence = new SiteRequestFence(guard, scope);
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>(resolve => { finish = resolve; });
    const fetchImpl = vi.fn<typeof fetch>(() => pending);
    const client = hostedSite(session, "s", { fence, fetchImpl });
    const apply = vi.fn();
    const request = () => {
      if (method === "uploadAsset") return client.uploadAsset(key, consent, new Uint8Array([1]), "image/png");
      if (method === "previewAccess") return client.previewAccess("t", valid.previewAccessSchema);
      return client[method]();
    };
    const result = request().then(apply);
    expect(fetchImpl).toHaveBeenCalledOnce();
    if (change === "logout") guard.noteSession(null);
    else fence.noteScope({ ...scope, [change]: "next" });
    finish(method === "uploadAsset" ? Response.json(accepted, { status: 202 })
      : method === "previewAccess" ? Response.json(valid.previewAccessTokenSchema, { status: 201 })
      : method === "failureTasks" ? Response.json({ tasks: [{ ...failureTask, siteId: scope.siteId }] })
      : Response.json(valid.domainsSchema));
    await expect(result).rejects.toBeInstanceOf(StaleCloudResponseError);
    expect(apply).not.toHaveBeenCalled();
    await expect(request()).rejects.toBeInstanceOf(StaleCloudResponseError);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
}

it("keeps hosted methods independent of browser storage and saved sessions", async () => {
  const fsModule = "node:fs";
  const { readFileSync } = await import(fsModule);
  const source: string = readFileSync(new URL("./cloudClient.ts", import.meta.url), "utf8");
  const start = source.indexOf("// M3 hosted transport");
  expect(start).toBeGreaterThan(0);
  expect(source.slice(start)).not.toMatch(/(?:local|session)storage|indexeddb|(?:save|loadSaved|clear)CloudSession/i);
});
