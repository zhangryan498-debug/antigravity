import { z } from "zod";

// Frozen M3-03 requests (contracts.ts:721-737). Verify and retire also allow If-Match.
const hostingEnvironmentSchema = z.enum(["preview","production"]);
export const domainGenerationSchema = z.number().int().positive();
const hostingIncumbent = {
  environment:hostingEnvironmentSchema, expectedEnvironmentGeneration:z.number().int().nonnegative(),
  expectedIncumbentPrimaryId:z.string().min(1).nullable(),
  expectedIncumbentPrimaryGeneration:z.number().int().nonnegative(),
};
export const registerDomainSchema = z.strictObject({...hostingIncumbent,hostname:z.string().trim().regex(/^[a-zA-Z0-9.-]+$/).toLowerCase()});
export const promoteDomainSchema = z.strictObject({...hostingIncumbent,expectedDomainGeneration:domainGenerationSchema});
export const versionedDomainSchema = z.strictObject({environment:hostingEnvironmentSchema,expectedDomainGeneration:domainGenerationSchema.optional()});

export const hostingRevocationSchema = z.strictObject({
  siteId:z.string().min(1).nullable().default(null),targetKind:z.enum(["product","release","asset"]),
  targetId:z.string().trim().min(1),reason:z.string().trim().min(1),
});
export const revocationLimitSchema = z.coerce.number().int().min(1).max(50);
export const revocationCursorSchema = z.uuid();

const id = z.string().min(1);
const generation = z.int().nonnegative();
const positive = z.int().positive();
const digest = z.string().regex(/^[0-9a-fA-F]{64}$/);
const reason = z.string().trim().min(1);
const sortedIds = z.array(id).refine(ids => ids.every((v, i) => i === 0 || ids[i - 1] <= v));

export function buildIdempotencyKey(input: string) {
  return "hosting:" + encodeURIComponent(reason.parse(input));
}

export function environmentPrecondition(value: number) {
  return { expectedEnvironmentGeneration: generation.parse(value) };
}

export function domainPrecondition(value: number) {
  return { expectedDomainGeneration: domainGenerationSchema.parse(value) };
}

export const hostedDomainSchema = z.strictObject({
  id, environment: hostingEnvironmentSchema, kind: z.literal("custom"), hostname: id,
  isPrimary: z.boolean(), domainGeneration: domainGenerationSchema,
  status: z.enum(["pending_ownership", "verified_ownership", "tls_pending", "ready", "failed", "suspended", "retired"]),
  ownershipVerifiedAt: z.string().nullable(), tlsVerifiedAt: z.string().nullable(),
  lastCheckedAt: z.string().nullable(), expiresAt: z.string().nullable(),
  challengeExpiresAt: z.string().nullable(), lastErrorCode: z.string().nullable(),
  proofReady: z.boolean(), dnsVerified: z.boolean(),
  challengeInstructions: z.strictObject({ type: z.literal("TXT"), name: id }).nullable(),
});
export const domainsSchema = z.strictObject({ domains: z.array(hostedDomainSchema) });

export const hostedEnvironmentSchema = z.strictObject({
  environment: hostingEnvironmentSchema, generation,
  status: z.enum(["empty", "live", "degraded", "unpublished"]),
  currentReleaseId: id.nullable(), activeDomainBindingId: id.nullable(),
  activeDomainGeneration: domainGenerationSchema.nullable(),
  activeBundleKey: digest.nullable(), activeContentManifestSha256: digest.nullable(),
  activatedAt: z.string().nullable(), activeHostname: id.nullable(), primaryHostname: id.nullable(),
  primaryProofReady: z.boolean(), activeProofReady: z.boolean(),
  measuredHealth: z.strictObject({
    status: z.enum(["unobserved", "unknown", "healthy", "degraded", "stale"]),
    source: z.enum(["none", "pre_commit_probe", "post_commit_monitor", "domain_monitor"]),
    checkedAt: z.string().nullable(), freshUntil: z.string().nullable(),
    generationChecked: generation.nullable(), detailCode: z.string().nullable(),
  }),
});
export const environmentsSchema = z.strictObject({
  environments: z.tuple([hostedEnvironmentSchema, hostedEnvironmentSchema])
    .refine(([a, b]) => a.environment !== b.environment),
});

export const hostedJobSchema = z.strictObject({
  jobId: id, targetId: id, stage: z.string(), attempt: generation, traceId: z.string(),
  status: z.enum(["queued", "running", "failed", "succeeded", "dead_letter"]),
  safeErrorCode: z.string().nullable(),
});
export const hostedFailureTaskSchema = z.strictObject({
  siteId: id, releaseId: id, status: z.literal("open"),
  failedAtProductionGeneration: generation, safeErrorCode: z.string().min(1), createdAt: z.string().min(1),
});
export const failureTasksSchema = z.strictObject({ tasks: z.array(hostedFailureTaskSchema) });
export const revocationTargetSchema = z.strictObject({
  targetKind: hostingRevocationSchema.shape.targetKind, targetId: id,
});
export const hostedRevocationSchema = revocationTargetSchema.extend({
  revocationId: id, siteId: id.nullable(), reason: id, revokedBy: id, revokedAt: z.string(),
});
export const revocationsSchema = z.strictObject({
  revocations: z.array(hostedRevocationSchema), nextCursor: id.nullable(),
});

export const rollbackPreviewSchema = z.strictObject({
  currentProductionGeneration: generation, incumbentReleaseId: id.nullable(), targetReleaseId: id,
  withdrawnProductIds: sortedIds, revokedTargets: z.array(revocationTargetSchema),
  withdrawalPolicy: z.literal("8b-Permissive-Withdrawal"), eligible: z.boolean(), rollbackPreviewDigest: digest,
  diff: z.strictObject({ added: z.array(id), modified: z.array(id), unchanged: z.array(id), removed: z.array(id) }),
});

export const hostingErrors = {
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
export const hostingErrorCodeSchema = z.enum(Object.keys(hostingErrors) as (keyof typeof hostingErrors)[]);
export const hostingErrorSchema = z.strictObject({
  error: z.strictObject({ code: hostingErrorCodeSchema, message: z.string() }),
});

export const HOSTED_ACTIVE_POLICY_VERSION = "m3-r8" as const;
const lowerDigest = z.string().regex(/^[a-f0-9]{64}$/);
export const assetContentType = z.enum(["image/png", "image/jpeg", "image/webp"]);
const assetFields = { productId: id, mediaRefId: id, inputSha256: lowerDigest };
export const hostedAssetStatusSchema = z.discriminatedUnion("validationState", [
  z.strictObject({
    ...assetFields, validationState: z.literal("verified"), sanitizedSha256: lowerDigest,
    measuredMime: assetContentType, width: positive, height: positive, bytes: positive,
  }),
  z.strictObject({
    ...assetFields, validationState: z.enum(["reserved", "quarantined", "rejected", "abandoned"]),
    sanitizedSha256: z.null(), measuredMime: z.null(), width: z.null(), height: z.null(), bytes: z.null(),
  }),
]);

// r8 6A metadata only. The bounded binary stream is separate.
export const assetConsentSchema = z.strictObject({
  consentConfirmed: z.literal(true), ...assetFields, sourceRevision: positive,
});
export function buildAssetConsent(input: z.input<typeof assetConsentSchema>) {
  return assetConsentSchema.parse(input);
}

const base = { expectedBaseGeneration: generation, expectedBaseReleaseId: id.nullable() };
const production = { expectedProductionGeneration: generation, expectedPreviousReleaseId: id.nullable() };
const bundle = { bundleKey: digest, contentManifestSha256: digest };
export const captureSchema = z.strictObject({
  expectedWorkspaceRevision: positive, expectedSiteRevision: positive, ...base, assetUploadIds: z.array(id),
});
export const releaseQuerySchema = z.strictObject({
  cursor: id.optional(), limit: positive.max(50).optional(),
});
export const previewAccessSchema = z.strictObject({ expectedPreviewGeneration: generation });
export const previewSchema = previewAccessSchema.extend({
  expectedReleaseVersion: positive, expectedPreviewReleaseId: id.nullable(),
});
export const submitSchema = z.strictObject({ expectedReleaseVersion: positive, ...bundle });
export const approveSchema = submitSchema.extend({
  ...base, expectedDomainBindingId: id, expectedDomainGeneration: domainGenerationSchema,
  expectedPolicyVersion: id, comment: z.string().optional(),
});
export const rejectSchema = z.strictObject({ expectedReleaseVersion: positive, reason });
export const publishSchema = rejectSchema.extend({ ...production, approvalDigest: digest });
export const rollbackSchema = z.strictObject({
  ...production, confirmedWithdrawnProductIds: sortedIds, rollbackPreviewDigest: digest, reason,
});
export const unpublishSchema = z.strictObject({
  expectedGeneration: generation, expectedPreviousReleaseId: id, reason,
});

export const unpublishResponseSchema = z.strictObject({
  environment: hostingEnvironmentSchema, generation, status: z.literal("unpublished"), releaseId: id,
});

export const jobAcceptedSchema = z.strictObject({ jobId: id, targetId: id, statusPath: id });
export const rollbackAcceptedSchema = z.strictObject({
  releaseId: id, releaseNumber: positive, version: z.literal(1), jobId: id, statusPath: id,
});

export const previewAccessTokenSchema = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
export const releaseTransitionSchema = z.strictObject({
  id, version: positive, status: z.enum(["draft", "awaiting_review", "approved"]),
  selfApproved: z.boolean(), approvalDigest: lowerDigest.nullable(),
});

const preflight = z.strictObject({ omissions: z.array(id), warnings: z.array(id), blockingCodes: z.array(id) });
const diffSummary = z.strictObject({ added: generation, modified: generation, removed: generation, unchanged: generation });
const releaseFields = {
  preflight, diffSummary, id, releaseNumber: positive, baseReleaseId: id.nullable(), baseGeneration: generation,
  canonicalHost: id, canonicalDomainEnvironment: hostingEnvironmentSchema,
  canonicalDomainBindingId: id, previewOnlyHost: z.boolean(), ...bundle,
};
function matchesHost(fields: { previewOnlyHost: boolean; canonicalDomainEnvironment: string }) {
  return fields.previewOnlyHost === (fields.canonicalDomainEnvironment === "preview");
}
export const captureFieldsSchema = z.strictObject({ ...releaseFields, version: z.literal(1) }).refine(matchesHost);
const readFields = {
  kind: z.enum(["standard", "rollback"]),
  createdBy: id, submittedBy: id.nullable(), approvedBy: id.nullable(), rejectedBy: id.nullable(), publishedBy: id.nullable(),
  checks: z.array(z.strictObject({
    jobId: id, attempt: positive, checkName: id, passed: z.boolean(), detailCode: id.nullable(),
    checkStage: z.enum(["preflight", "stage", "health_probe", "commit", "cache_retire"]),
  })),
  ...releaseFields, version: positive, sourceWorkspaceRevision: positive, sourceSiteRevision: positive,
  approvedDomainBindingId: id.nullable(), approvedDomainGeneration: domainGenerationSchema.nullable(),
  approvedPolicyVersion: id.nullable(), jobId: id.nullable(),
  status: z.enum(["draft", "awaiting_review", "approved", "publishing", "published", "failed", "rolled_back"]),
};
export const releaseFieldsSchema = z.strictObject(readFields).refine(matchesHost);
export const releaseDetailSchema = z.strictObject({ ...readFields, approvalDigest: lowerDigest.optional() })
  .refine(matchesHost)
  .refine(row => row.status === "approved" || !("approvalDigest" in row));
export const releasesSchema = z.strictObject({ releases: z.array(releaseFieldsSchema), nextCursor: id.nullable() });
export const releaseDiffSchema = z.strictObject({
  baseReleaseId: id.nullable(), ...preflight.shape, nextCursor: id.nullable(),
  items: z.array(z.strictObject({
    itemKind: z.enum(["site_config", "theme", "page", "product", "asset", "sitemap", "robots"]),
    stableItemId: id, changeType: z.enum(["added", "modified", "removed", "unchanged"]),
    outputPath: id.nullable(), ordinal: generation,
  })),
});
