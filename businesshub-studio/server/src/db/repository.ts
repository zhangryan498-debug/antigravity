import { hostingOperation, saveRetirementProgress, type RetirementProgress, type HostingInput, type HostingResult } from "../modules/hosting/routes.js";
import { AiSettingsError, openCustomCredential, sealCustomCredential } from "../modules/ai/settings.js";
import type { CredentialKeys } from "../modules/shopify/credentials.js";
import { listingBlockers, reconcileListing } from "../modules/workspace/siteReconciler.js";
import type { ModelPrice } from "../modules/ai/providers.js";
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { permitsSiteReferences, legacyRows, authorizeWorkspaceChange, siteProjection, WorkspaceChangeError } from "../modules/workspace/permissions.js";
import { isDeepStrictEqual } from "node:util";
import pg from "pg";
import { migrateSqlite } from "./migrations.js";
import {
  createDefaultStudioSeed,
  customSpendAlertAckActionSchema,
  customSpendAlertAckResponseSchema,
  customSpendAlertItemSchema,
  hasPermission,
  memberPasswordSchema,
  stateSchema,
  type CreateSite,
  type PatchSite,
  type ListingSource,
  type ProductStatus,
  type Role,
  type SchedulerConfig,
  type ShopifyConnectionView,
  type ShopifyProductMapping,
  type ShopifyWebhookJob,
  type StudioState,
  type Suggestion,
  type SuggestionTarget,
} from "../contracts.js";

export type UserRecord = {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  createdAt: string;
};

export type TenantRecord = {
  id: string;
  name: string;
  slug: string;
  status: string;
  dailyBudgetUsdMicros: number;
  aiCircuitOpen: boolean;
  createdAt: string;
};

export type StoredTenantAiSettings = { provider: string; region: string; encryptedCredential: string };

export type AiModelPreferenceScope = {
  tenantId: string;
  userId: string;
  provider: string;
  region: string;
};
export type AiModelSelection = { modelId: string; displayName: string };
export type AiModelPreference = AiModelPreferenceScope & AiModelSelection;
export type AiModelAcceptance = AiModelPreferenceScope & { model?: AiModelSelection; generationOrder?: number };

type PreferenceWrite = { committedOrder: number; pending: number; tail: Promise<void> };
type TenantGenerations = { nextOrder: number; activeOrders: Set<number>; writes: Map<string, PreferenceWrite> };
const activeGenerations = new WeakMap<Repository, Map<string, TenantGenerations>>();

function evictPreferenceWrite(state: TenantGenerations, key: string, write: PreferenceWrite) {
  // Orders enter the set in increasing order. Keep the watermark while a
  // generation that can still use it is active, including a retry of that order.
  const oldest = state.activeOrders.values().next().value ?? Infinity;
  if (write.pending === 0 && write.committedOrder < oldest) state.writes.delete(key);
}

export function beginAiModelGeneration(repo: Repository, tenantId: string) {
  let tenants = activeGenerations.get(repo);
  if (!tenants) {
    tenants = new Map();
    activeGenerations.set(repo, tenants);
  }
  let tenant = tenants.get(tenantId);
  if (!tenant) {
    tenant = { nextOrder: 0, activeOrders: new Set(), writes: new Map() };
    tenants.set(tenantId, tenant);
  }
  const state = tenant;
  const scopes = tenants;
  const order = ++state.nextOrder;
  state.activeOrders.add(order);
  return {
    order,
    finish: () => {
      const oldest = state.activeOrders.values().next().value;
      state.activeOrders.delete(order);
      if (state.activeOrders.size === 0) scopes.delete(tenantId);
      else if (order === oldest) {
        for (const [key, write] of state.writes) evictPreferenceWrite(state, key, write);
      }
    },
  };
}

async function orderAiModelPreference(
  repo: Repository, input: AiModelAcceptance, commit: (writePreference: boolean) => Promise<void>,
): Promise<void> {
  const standalone = input.generationOrder === undefined ? beginAiModelGeneration(repo, input.tenantId) : undefined;
  try {
    const order = input.generationOrder ?? standalone!.order;
    const state = activeGenerations.get(repo)!.get(input.tenantId)!;
    const key = JSON.stringify([input.userId, input.provider, input.region]);
    let write = state.writes.get(key);
    if (!write) {
      write = { committedOrder: 0, pending: 0, tail: Promise.resolve() };
      state.writes.set(key, write);
    }
    const scope = write;
    scope.pending += 1;
    // Hold the queue through commit so failed writes never advance the order.
    const result = scope.tail.then(async () => {
      const writePreference = order > scope.committedOrder;
      await commit(writePreference);
      if (writePreference) scope.committedOrder = order;
    }).finally(() => {
      scope.pending -= 1;
      evictPreferenceWrite(state, key, scope);
    });
    scope.tail = result.catch(() => undefined);
    await result;
  } finally {
    standalone?.finish();
  }
}

export class AiModelAcceptanceError extends Error {
  constructor(readonly code: "MEMBERSHIP_REQUIRED" | "AI_CIRCUIT_OPEN" | "BUDGET_EXCEEDED") { super(code); }
}

function validateModelAcceptance(input: AiModelAcceptance): void {
  for (const value of [input.tenantId, input.userId, input.provider, input.region]) {
    if (typeof value !== "string" || !value.trim()) throw new Error("Invalid model preference scope");
  }
  if (input.model !== undefined && (!input.model ||
      typeof input.model.modelId !== "string" || !input.model.modelId.trim() ||
      typeof input.model.displayName !== "string" || !input.model.displayName.trim())) {
    throw new Error("Invalid model preference selection");
  }
}

export type MembershipRecord = {
  id: string;
  tenantId: string;
  userId: string;
  role: Role;
  status: string;
};

export type SessionContext = {
  user: Omit<UserRecord, "passwordHash">;
  tenant: TenantRecord;
  role: Role;
};

export type WorkspaceSnapshot = {
  tenantId: string;
  revision: number;
  state: StudioState;
  updatedBy: string | null;
  updatedAt: string;
};

export type AuditEntry = {
  id: string;
  tenantId: string;
  actorId: string;
  actorEmail: string;
  actorRole: Role;
  action: string;
  resourceType: string;
  resourceId: string;
  reason?: string;
  traceId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type StoredShopifyConnection = ShopifyConnectionView & {
  encryptedToken?: string;
  encryptedWebhookSecret?: string;
};

export class VersionConflictError extends Error {
  readonly currentRevision: number;
  constructor(currentRevision: number) {
    super(`版本冲突：服务端当前版本为 v${currentRevision}，请先拉取最新数据后再提交`);
    this.currentRevision = currentRevision;
  }
}

export class MemberPasswordRequiredError extends Error {
  constructor() { super("新成员必须设置至少 8 位的初始密码"); }
}

function newMemberPassword(password?: string): string {
  if (password === undefined) throw new MemberPasswordRequiredError();
  return memberPasswordSchema.parse(password);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hex] = parts;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(hex, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function redactMetadata(meta: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (/key|token|secret|password|authorization/i.test(k)) {
      clean[k] = "[REDACTED]";
    } else if (typeof v === "string") {
      clean[k] = v.replace(
        /(sk-[A-Za-z0-9_-]{8,}|shpat_[A-Za-z0-9_-]{8,}|Bearer\s+[A-Za-z0-9._-]+)/gi,
        "[REDACTED]",
      );
    } else {
      clean[k] = v;
    }
  }
  return clean;
}


type SiteRoleView = NonNullable<ReturnType<typeof siteProjection>>;
type GrantInput = { tenantId: string; siteId: string; actorId: string; traceId: string; memberId?: string; method: string; role?: Role; revision?: number };
export type Row = Record<string, unknown>;
const visibleRolesSql = `SELECT s.id, s.lifecycle_status, m.role AS tenant_role, b.role AS binding FROM memberships m
  JOIN sites s ON s.tenant_id=m.tenant_id LEFT JOIN site_role_bindings b ON b.tenant_id=m.tenant_id AND b.site_id=s.id AND b.user_id=m.user_id
  WHERE m.tenant_id=? AND m.user_id=? AND m.status='active' ORDER BY s.id`;
const generationTargetSql = `SELECT s.id, s.lifecycle_status, s.draft_json, m.role AS tenant_role, b.role AS binding
  FROM sites s JOIN memberships m ON m.tenant_id=s.tenant_id
  LEFT JOIN site_role_bindings b ON b.tenant_id=s.tenant_id AND b.site_id=s.id AND b.user_id=m.user_id
  WHERE s.tenant_id=? AND s.id=? AND m.user_id=? AND m.status='active'`;

function generationDraft(row: Row | undefined): StudioState["site"] | undefined {
  const permissions = row && siteProjection(row.tenant_role as Role, String(row.id), row.binding as Role | undefined)?.permissions;
  if (!row || !permissions?.includes("workspace:read")) throw new WorkspaceChangeError(404,"SITE_NOT_FOUND","Site unavailable");
  if (row.lifecycle_status === "archived" || !permissions.includes("site:write") || !permissions.includes("ai:generate"))
    throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Generation denied");
  // The default site's authoritative draft lives in the tenant workspace.
  return row.id === "site-default" ? undefined : fromJson<StudioState["site"]>(row.draft_json);
}

function visibleRoles(rows: Row[]): SiteRoleView[] {
  return rows.flatMap(row => siteProjection(row.tenant_role as Role, String(row.id), row.binding as Role | undefined) ?? []);
}

function authorizeLegacySave(rows: Row[], stored: unknown, incoming: StudioState) {
  const current = stateSchema.parse(stored);
  const roles = visibleRoles(rows);
  const site = roles.find(row => row.siteId === "site-default");
  const role = rows[0]?.tenant_role as Role;
  if (!site || !hasPermission(role,"workspace:write")) throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Workspace write denied");
  const merged = legacyRows(current,new Set(roles.map(row => row.siteId)),incoming);
  if (rows.some(r => r.id === "site-default" && r.lifecycle_status === "archived") && JSON.stringify(current.site) !== JSON.stringify(merged.site)) {
    throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Archived draft is read-only");
  }
  authorizeWorkspaceChange(role,current,merged,site.permissions);
  return merged;
}
export type Statement = [string, ...(string | number | null)[]];
function* grantOperation(input: GrantInput): Generator<Statement, Record<string, unknown>, Row[]> {
  const { tenantId, siteId, actorId, memberId, method, traceId } = input;
  const [actor] = yield [`SELECT m.role,u.email FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.tenant_id=? AND m.user_id=? AND m.status='active'`, tenantId, actorId];
  if (!actor || !["owner","admin"].includes(String(actor.role))) throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Manager required");
  const [site] = yield ["SELECT site_revision FROM sites WHERE tenant_id=? AND id=?", tenantId, siteId];
  if (!site) throw new WorkspaceChangeError(404,"SITE_NOT_FOUND","Site unavailable");
  const revision = Number(site.site_revision);
  if (!memberId) {
    const members = yield [`SELECT b.user_id AS "userId",b.role FROM site_role_bindings b JOIN memberships m ON m.tenant_id=b.tenant_id AND m.user_id=b.user_id
      WHERE b.tenant_id=? AND b.site_id=? AND m.status='active' ORDER BY b.user_id`,tenantId,siteId];
    return {members,revision};
  }
  const [target] = yield ["SELECT role FROM memberships WHERE tenant_id=? AND user_id=? AND status='active'", tenantId,memberId];
  if (!target) throw new WorkspaceChangeError(404,"MEMBER_NOT_FOUND","Member unavailable");
  const [existing] = yield ['SELECT user_id AS "userId",role FROM site_role_bindings WHERE tenant_id=? AND site_id=? AND user_id=?',tenantId,siteId,memberId];
  if (method === "GET") return {binding:existing ?? null,revision};
  if (["admin","owner"].some(role => target.role === role || input.role === role)) throw new WorkspaceChangeError(422,"VALIDATION_FAILED","Manager roles are protected");
  if (input.revision !== revision) throw new VersionConflictError(revision);
  if (input.role === existing?.role) return {binding:existing ?? null,revision};
  const now = new Date().toISOString();
  if (input.role) yield [`INSERT INTO site_role_bindings (tenant_id,site_id,user_id,role,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT (tenant_id,site_id,user_id) DO UPDATE SET role=excluded.role,updated_at=excluded.updated_at`,tenantId,siteId,memberId,input.role,actorId,now,now];
  else yield ["DELETE FROM site_role_bindings WHERE tenant_id=? AND site_id=? AND user_id=?",tenantId,siteId,memberId];
  yield ["UPDATE sites SET site_revision=?,updated_at=? WHERE tenant_id=? AND id=?",revision+1,now,tenantId,siteId];
  if (siteId === "site-default") yield ["UPDATE tenant_workspaces SET revision=?,updated_by=?,updated_at=? WHERE tenant_id=?",revision+1,actorId,now,tenantId];
  const action = input.role ? "site.role.upserted" : "site.role.deleted";
  const metadata = JSON.stringify({siteId,memberId,role:input.role ?? null});
  yield [`INSERT INTO audit_logs (id,tenant_id,actor_id,actor_email,actor_role,action,resource_type,resource_id,trace_id,metadata_json,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,randomBytes(16).toString("hex"),tenantId,actorId,String(actor.email),String(actor.role),action,"site",siteId,traceId,metadata,now];
  yield [`INSERT INTO outbox_events (event_id,tenant_id,event_type,version,actor_id,trace_id,payload_json,occurred_at) VALUES (?,?,?,?,?,?,?,?)`,
    randomBytes(16).toString("hex"),tenantId,action,revision+1,actorId,traceId,metadata,now];
  return {binding:input.role ? {userId:memberId,role:input.role} : null,revision:revision+1};
}
type RegistryAction =
  | { kind: "create"; body: CreateSite; key: string; digest: string; path: string }
  | { kind: "listingSource"; source?: ListingSource }
  | { kind:"readiness"; scheduled:boolean }
  | { kind: "manifest" }
  | { kind: "list"; limit: number; after?: [string,string]; q?: string; listing?: string; lifecycle?: string }
  | { kind: "patch"; siteId:string; revision:number; body:PatchSite }
  | { kind:"suggestion"; siteId:string; id:string; decision:"accept"|"revoke"; force?:boolean }
  | { kind: "release"; siteId:string; revision:number; releaseId?:string }
  | { kind: "detail"; siteId: string }
  | { kind: "archive" | "restore"; siteId: string; revision: number }
  | {kind:"delist" | "relist"; siteId: string; revision: number };
type RegistryInput = { tenantId: string; actorId: string; traceId: string; action: RegistryAction };
function fromJson<T>(value: unknown): T {
  return (typeof value === "string" ? JSON.parse(value) : value) as T;
}
function* checkCapacity(tenantId: string): Generator<Statement, void, Row[]> {
  const [count] = yield ["SELECT count(*) AS total FROM sites WHERE tenant_id=? AND lifecycle_status <> 'archived'",tenantId];
  if (Number(count.total) >= 50) throw new WorkspaceChangeError(422,"SITE_LIMIT_EXCEEDED","Tenant site limit reached");
}
function hostedSiteSeeds(tenantId: string, siteId: string, now: string): Statement[] {
  return [
    ["INSERT INTO site_environments (tenant_id, site_id, environment, generation, status, health_status, health_source, updated_at) " +
      "VALUES (?, ?, 'preview', 0, 'empty', 'unobserved', 'none', ?), (?, ?, 'production', 0, 'empty', 'unobserved', 'none', ?)",
      tenantId, siteId, now, tenantId, siteId, now],
    ["INSERT INTO hosted_site_event_streams (tenant_id, site_id, last_site_seq, updated_at) VALUES (?, ?, 0, ?)",
      tenantId, siteId, now],
  ];
}

function* registryOperation(input: Omit<RegistryInput,"action"> & {action: RegistryAction | {kind:"committedSave"; now:string; previous:StudioState} | {kind:"initialize"} | {kind:"scheduled"}}): Generator<Statement, Row, Row[]> {
  const { tenantId, actorId, action, traceId } = input;
  const [member] = yield ["SELECT m.role,u.email FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.tenant_id=? AND m.user_id=? AND m.status='active'",tenantId,actorId];
  const actor = member ?? ((action.kind === "committedSave" || action.kind === "scheduled" || (action.kind === "readiness" && action.scheduled)) ? {email:"",role:"system"} : undefined);
  if (!actor) throw new WorkspaceChangeError(403,"TENANT_ACCESS_DENIED","Active membership required");
  const roles = visibleRoles(yield [visibleRolesSql,tenantId,actorId]);
  const access = new Map(roles.map(role => [role.siteId,role.permissions]));
  const requireRead = (id: string) => {
    if (!access.get(id)?.includes("workspace:read")) throw new WorkspaceChangeError(404,"SITE_NOT_FOUND","Site unavailable");
  };
  const [workspace] = yield ["SELECT state_json,revision FROM tenant_workspaces WHERE tenant_id=?",tenantId];
  const state = fromJson<StudioState>(workspace.state_json);
  const ready = new Set(state.products.filter(p => p.status === "ready").map(p => p.id));
  const now = action.kind === "committedSave" ? action.now : new Date().toISOString();
  const siteData = (row: Row) => {
    const isDefault = row.id === "site-default";
    const draft = isDefault ? state.site : fromJson<StudioState["site"]>(row.draft_json);
    const history = isDefault ? state.releases : fromJson<StudioState["releases"]>(row.releases_json);
    const releases = history.filter(r => (r.siteId ?? "site-default") === row.id);
    const backup = isDefault ? state.restoreBackup : fromJson(row.restore_backup_json);
    return {draft,releases,backup,revision:Number(isDefault ? workspace.revision : row.site_revision)};
  };
  function* readSite(id: string): Generator<Statement,Row,Row[]> {
    requireRead(id);
    const [row] = yield ["SELECT * FROM sites WHERE tenant_id=? AND id=?",tenantId,id];
    if (!row) throw new WorkspaceChangeError(404,"SITE_NOT_FOUND","Site unavailable");
    return row;
  }
  function* listingVetoes(): Generator<Statement,Set<string>,Row[]> {
    const [snapshot] = yield ["SELECT sites_json FROM site_listing_sources WHERE tenant_id=?",tenantId];
    const entries = snapshot ? fromJson<ListingSource["sites"]>(snapshot.sites_json) : [];
    return new Set(entries.filter(e => !e.allowListing).map(e => e.siteId));
  }
  function* project(row: Row, detail: boolean): Generator<Statement,Row,Row[]> {
    const id = String(row.id);
    const {draft,releases,backup,revision} = siteData(row);
    const flags = yield ["SELECT product_id,publication_state,featured FROM site_product_flags WHERE tenant_id=? AND site_id=?",tenantId,id];
    const byProduct = new Map(flags.map(f => [f.product_id,f]));
    const excluded = new Set(flags.filter(f => f.publication_state === "excluded").map(f => f.product_id));
    const ids = (draft.productIds ?? []).filter(pid => ready.has(pid) && !excluded.has(pid));
    const site = {id,slug:row.slug,name:row.name,lifecycleStatus:row.lifecycle_status === "archived" ? "archived" : releases.length ? "active" : "draft",
      listingState:row.listing_state ?? "unlisted",listingReason:row.listing_reason,siteRevision:revision,
      effectiveReadyProductCount:ids.length,latestReleaseVersion:releases.reduce((v,r) => Math.max(v,r.version),0) || null,
      updatedAt:row.updated_at,capabilities:access.get(id)};
    if (!detail) return site;
    const blockers = listingBlockers(site.lifecycleStatus === "archived",draft.generated === true,ids.length,releases.length,(yield* listingVetoes()).has(id));
    const canRelist = row.listing_state === "delisted" && blockers.length === 0 && !!site.capabilities?.includes("site:list_manage");
    return {site,draft,blockers,canRelist,siteRevision:revision,effectiveProductIds:ids,capabilities:site.capabilities,
      releases:releases.map(({id,version,createdAt}) => ({id,version,createdAt})),restoreBackup:backup ?? null,
      productFlags:(draft.productIds ?? []).map(productId => ({productId,publicationState:byProduct.get(productId)?.publication_state ?? "assigned",featured:Boolean(byProduct.get(productId)?.featured)}))};
  }
  function* audit(event:string, resource:string, id:string, metadata:string): Generator<Statement,void,Row[]> {
      yield [`INSERT INTO audit_logs (id,tenant_id,actor_id,actor_email,actor_role,action,resource_type,resource_id,trace_id,metadata_json,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`,randomBytes(16).toString("hex"),tenantId,actorId,String(actor.email),String(actor.role),event,resource,id,traceId,metadata,now];
    }
  function* reconcileRows(rows: Row[], reservedId?: string, command?: "delist" | "relist", bumped = new Set<string>()): Generator<Statement,number,Row[]> {
    const vetoed = yield* listingVetoes();
    let changedSites = 0;
    let workspaceChanged = false;
    for (const row of rows) {
      const id = String(row.id);
      const {draft,releases} = siteData(row);
      const site = yield* project(row,false);
      const blockers = listingBlockers(site.lifecycleStatus === "archived",draft.generated === true,
        Number(site.effectiveReadyProductCount),releases.length,vetoed.has(id));
      const listedAt = row.listed_at instanceof Date ? row.listed_at.toISOString() : row.listed_at as string | null;
      let next = reconcileListing(row.listing_state,row.listing_delist_source,row.auto_maintain_listing,listedAt,blockers,now);
      if (command === "relist") {
        if (row.listing_state === "listed") throw new WorkspaceChangeError(409,"SITE_ALREADY_LISTED","Site already listed");
        if (next.state !== "delisted" || blockers.length) throw new WorkspaceChangeError(422,"SITE_NOT_ELIGIBLE_FOR_LISTING","Site cannot be re-listed",undefined,blockers);
        next = {state:"listed",source:null,reason:null,automatic:true,listedAt:now};
        const task = state.tasks.find(t => t.dedupeKey === "listing:site:" + id);
        if (task) { task.state = "done"; workspaceChanged = true; }
      }
      if (command === "delist") next = {state:"delisted",source:"manual",reason:"MANUAL_HOLD",automatic:false,listedAt:null};
      if (next.state === "delisted") {
        const dedupeKey = "listing:site:" + id;
        const task = state.tasks.find(t => t.dedupeKey === dedupeKey);
        const description = [next.reason,...blockers.filter(b => b !== next.reason)].join(", ");
        if (!task) {
          state.tasks.push({id:randomBytes(16).toString("hex"),title:"Review site listing",source:"listing",priority:"normal",
            state:"todo",dedupeKey,linkedSiteId:id,description});
          workspaceChanged = true;
        } else if (task.description !== description || task.state === "done") {
          task.description = description;
          if (task.state === "done") task.state = "todo";
          workspaceChanged = true;
        }
      }
      if (row.listing_state === next.state && row.listing_reason === next.reason && row.listing_delist_source === next.source &&
        row.lifecycle_status === site.lifecycleStatus && row.auto_maintain_listing != null &&
        Boolean(row.auto_maintain_listing) === next.automatic && listedAt === next.listedAt) continue;
      changedSites++;
      workspaceChanged ||= id === "site-default";
      const siteRevision = Number(site.siteRevision) + (id === reservedId || bumped.has(id) ? 0 : 1);
      yield [`UPDATE sites SET listing_state=?,listing_reason=?,listing_delist_source=?,listed_at=?,auto_maintain_listing=?,
        lifecycle_status=?,site_revision=?,updated_at=? WHERE tenant_id=? AND id=?`,next.state,next.reason,next.source,next.listedAt,
        next.automatic ? "1" : "0",String(site.lifecycleStatus),siteRevision,now,tenantId,id];
      const metadata = JSON.stringify({siteId:id,reason:next.reason,listingState:next.state});
      yield* audit("site.listing.changed","site",id,metadata);
      yield [`INSERT INTO outbox_events (event_id,tenant_id,event_type,version,actor_id,trace_id,payload_json,occurred_at)
        VALUES (?,?,?,?,?,?,?,?)`,randomBytes(16).toString("hex"),tenantId,"site.listing.changed",siteRevision,actorId,traceId,metadata,now];
    }
    if (workspaceChanged) {
      const workspaceRevision = Number(workspace.revision) + (reservedId === "site-default" ? 0 : 1);
      workspace.revision = workspaceRevision;
      yield ["UPDATE tenant_workspaces SET state_json=?,revision=?,updated_by=?,updated_at=? WHERE tenant_id=?",JSON.stringify(state),workspaceRevision,actorId,now,tenantId];
      yield ["UPDATE sites SET site_revision=?,updated_at=? WHERE tenant_id=? AND id='site-default'",workspaceRevision,now,tenantId];
    }
    return changedSites;
  }
  if (action.kind === "readiness") {
    const rows = yield ["SELECT * FROM sites WHERE tenant_id=? AND lifecycle_status <> 'archived' ORDER BY id",tenantId];
    const sites = [];
    for (const row of rows) {
      const id = String(row.id);
      if (!action.scheduled && !access.has(id)) continue;
      const summary = yield* project(row,false);
      sites.push({id,ready:siteData(row).draft.generated && Number(summary.effectiveReadyProductCount) > 0});
    }
    return {sites};
  }
  if (action.kind === "scheduled") {
    const [source] = yield ["SELECT revision FROM site_listing_sources WHERE tenant_id=?", tenantId];
    if (source) yield* reconcileRows(yield ["SELECT * FROM sites WHERE tenant_id=? ORDER BY id", tenantId]);
    return {};
  }
  if (action.kind === "committedSave") {
    const currentIds = new Set(state.products.map(p => p.id));
    const deleted = new Set(action.previous.products.map(p => p.id).filter(id => !currentIds.has(id)));
    const catalogChanged = JSON.stringify(action.previous.products) !== JSON.stringify(state.products);
    const rows = catalogChanged ? yield ["SELECT * FROM sites WHERE tenant_id=? ORDER BY id",tenantId] :
      yield ["SELECT * FROM sites WHERE tenant_id=? AND id='site-default'",tenantId];
    const bumped = new Set<string>();
    for (const row of rows) {
      const id = String(row.id);
      const {draft} = siteData(row);
      const selected = draft.productIds ?? [];
      const surviving = selected.filter(pid => !deleted.has(pid));
      if (surviving.length !== selected.length) {
        draft.productIds = surviving;
        row.draft_json = JSON.stringify(draft);
        if (id === "site-default") {
          yield ["UPDATE tenant_workspaces SET state_json=? WHERE tenant_id=?",JSON.stringify(state),tenantId];
        } else {
          bumped.add(id);
          row.site_revision = Number(row.site_revision) + 1;
        }
        yield ["UPDATE sites SET draft_json=?,site_revision=?,updated_at=? WHERE tenant_id=? AND id=?",
          String(row.draft_json),Number(row.site_revision),now,tenantId,id];
      }
      const previous = id === "site-default" ? action.previous.site.productIds : selected;
      const retained = new Set(surviving);
      for (const pid of previous.filter(pid => !retained.has(pid))) {
        yield ["DELETE FROM site_product_flags WHERE tenant_id=? AND site_id=? AND product_id=?",tenantId,id,pid];
      }
    }
    yield* reconcileRows(rows,"site-default",undefined,bumped);
    return {state};
  }
  if (action.kind === "initialize") {
    const inert = yield ["SELECT * FROM sites WHERE tenant_id=? AND listing_state IS NULL ORDER BY id",tenantId];
    yield* reconcileRows(inert.filter(row => access.get(String(row.id))?.includes("workspace:read")));
    return {};
  }
  if (action.kind === "delist" || action.kind === "relist") {
    const row = yield* readSite(action.siteId);
    if (!access.get(action.siteId)?.includes("site:list_manage")) throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Listing permission required");
    if (action.kind === "delist" && row.lifecycle_status === "archived") throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Archived site is read-only");
    const {revision} = siteData(row);
    if (revision !== action.revision) throw new VersionConflictError(revision);
    yield* reconcileRows([row],undefined,action.kind);
    return yield* project(yield* readSite(action.siteId),true);
  }
  if (action.kind === "listingSource") {
    const [tenant] = yield ["SELECT status FROM tenants WHERE id=?",tenantId];
    if (tenant?.status !== "active" || !hasPermission(actor.role as Role,"tenant:manage"))
      throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Active tenant manager required");
    const [stored] = yield ["SELECT * FROM site_listing_sources WHERE tenant_id=?",tenantId];
    const canonical = (sites: ListingSource["sites"]) => sites.map(({siteId,allowListing}) => ({siteId,allowListing}))
      .sort((a,b) => a.siteId < b.siteId ? -1 : a.siteId > b.siteId ? 1 : 0);
    const previous = stored && {schemaVersion:1,revision:Number(stored.revision),sites:canonical(fromJson<ListingSource["sites"]>(stored.sites_json))};
    if (!action.source) return previous ? {source:previous,updatedAt:stored.updated_at,updatedBy:stored.updated_by} : {source:null};
    const {revision} = action.source;
    const entries = canonical(action.source.sites);
    const rows = yield ["SELECT * FROM sites WHERE tenant_id=? ORDER BY id",tenantId];
    const ids = new Set(rows.map(row => row.id));
    if (entries.some(e => !ids.has(e.siteId))) throw new WorkspaceChangeError(404,"SITE_NOT_FOUND","Site unavailable");
    const contents = JSON.stringify(entries);
    if (previous?.revision === revision && JSON.stringify(previous.sites) === contents) return {revision,changedSites:0};
    if (revision !== (previous?.revision ?? 0) + 1) throw new WorkspaceChangeError(409,"VERSION_CONFLICT","Expected next source revision");
    yield [`INSERT INTO site_listing_sources (tenant_id,revision,sites_json,updated_at,updated_by) VALUES (?,?,?,?,?)
      ON CONFLICT (tenant_id) DO UPDATE SET revision=excluded.revision,sites_json=excluded.sites_json,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
      tenantId,revision,contents,now,actorId];
    const changedSites = yield* reconcileRows(rows);
    yield* audit("site.listing-source.replaced","listing-source",tenantId,JSON.stringify({revision,changedSites,outcome:"accepted"}));
    return {revision,changedSites};
  }
  if (action.kind === "manifest") {
    const [source] = yield ["SELECT sites_json FROM site_listing_sources WHERE tenant_id=?", tenantId];
    const entries = source ? fromJson<{siteId: string; allowListing: boolean}[]>(source.sites_json) : [];
    const vetoed = new Set(entries.filter(entry => !entry.allowListing).map(entry => entry.siteId));
    const rows = yield ["SELECT * FROM sites WHERE tenant_id=? AND listing_state='listed' AND listing_delist_source IS NULL AND auto_maintain_listing=TRUE", tenantId];
    const sites = [];
    for (const row of rows) {
      const siteId = String(row.id);
      if (!access.get(siteId)?.includes("workspace:read")) continue;
      const {draft, releases} = siteData(row);
      const summary = yield* project(row, false);
      if (listingBlockers(row.lifecycle_status === "archived", draft.generated === true,
        Number(summary.effectiveReadyProductCount), releases.length, vetoed.has(siteId)).length) continue;
      const latest = releases.reduce((a, b) => a.version > b.version ? a : b);
      sites.push({siteId, slug: String(row.slug), name: row.name, releaseId: latest.id, releaseVersion: latest.version});
    }
    const ascii = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
    sites.sort((a, b) => ascii(a.slug, b.slug) || ascii(a.siteId, b.siteId));
    return {schemaVersion: 1, sites};
  }
  if (action.kind === "suggestion") {
    const row = yield* readSite(action.siteId);
    const rights = access.get(action.siteId)!;
    if (row.lifecycle_status === "archived" || !rights.includes("site:write") || !rights.includes("ai:accept"))
      throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Site action denied");
    const [item] = yield ["SELECT * FROM suggestions WHERE tenant_id=? AND id=? AND COALESCE(target_site_id,'site-default')=? AND target_kind='site'",tenantId,action.id,action.siteId];
    if (!item) throw new WorkspaceChangeError(404,"SUGGESTION_NOT_FOUND","Suggestion unavailable");
    const accept = action.decision === "accept";
    if (item.review_status !== (accept ? "pending" : "accepted")) throw new WorkspaceChangeError(409,"INVALID_STATE","Invalid suggestion state");
    const field = item.target_field as "kicker" | "headline" | "description" | "cta";
    const {draft,revision} = siteData(row);
    const previous = draft[field];
    if (!accept && !action.force && previous !== item.content) throw new WorkspaceChangeError(409,"REVOKE_CONFLICT","Site field changed after acceptance");
    draft[field] = String(accept ? item.content : item.previous_value ?? "");
    yield ["UPDATE sites SET draft_json=?,site_revision=?,updated_at=? WHERE tenant_id=? AND id=?",JSON.stringify(draft),revision+1,now,tenantId,action.siteId];
    if (action.siteId === "site-default") {
      workspace.revision = revision + 1;
      yield ["UPDATE tenant_workspaces SET state_json=?,revision=?,updated_by=?,updated_at=? WHERE tenant_id=?",
        JSON.stringify(state),revision+1,actorId,now,tenantId];
      yield ["INSERT INTO outbox_events (event_id,tenant_id,event_type,version,actor_id,trace_id,payload_json,occurred_at) VALUES (?,?,?,?,?,?,?,?)",
        randomBytes(16).toString("hex"),tenantId,accept ? "ai.v1.suggestion_accepted" : "ai.v1.suggestion_revoked",
        revision+1,actorId,traceId,JSON.stringify({revision:revision+1,productCount:state.products.length}),now];
    }
    const status = accept ? "accepted" : "revoked";
    yield ["UPDATE suggestions SET review_status=?,previous_value=?,decided_by=?,decided_at=? WHERE tenant_id=? AND id=?",status,accept ? previous : String(item.previous_value ?? ""),actorId,now,tenantId,action.id];
    yield* audit("ai.suggestion_"+status,"suggestion",action.id,JSON.stringify({siteId:action.siteId}));
    yield* reconcileRows([yield* readSite(action.siteId)],action.siteId);
    return yield* project(yield* readSite(action.siteId),true);
  }
  if (action.kind === "detail") return yield* project(yield* readSite(action.siteId),true);
  if (action.kind === "list") {
    const sites: Row[] = [];
    const rows = yield ["SELECT id,name FROM sites WHERE tenant_id=? ORDER BY name,id",tenantId];
    let after = !action.after;
    for (const row of rows) {
      if (!access.get(String(row.id))?.includes("workspace:read")) continue;
      if (!after) {
        after = row.name === action.after![0] && row.id === action.after![1];
        continue;
      }
      if (action.q && !String(row.name).toLowerCase().includes(action.q.toLowerCase())) continue;
      const summary = yield* project(yield* readSite(String(row.id)),false);
      if ((action.listing && action.listing !== summary.listingState) || (action.lifecycle && action.lifecycle !== summary.lifecycleStatus)) continue;
      sites.push(summary);
      if (sites.length > action.limit) break;
    }
    const page = sites.slice(0,action.limit);
    const last = page.at(-1);
    return {sites:page,nextCursor:sites.length > page.length && last ? Buffer.from(JSON.stringify([last.name,last.id])).toString("base64url") : null};
  }
  let siteId: string;
  let revision: number;
  if (action.kind === "create") {
    if (!hasPermission(actor.role as Role,"site:create")) throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Manager required");
    const {body,key,digest,path} = action;
    const [cached] = yield ["SELECT * FROM idempotency_keys WHERE tenant_id=? AND idem_key=?",tenantId,key];
    if (cached) {
      if (cached.actor_id !== actorId || cached.method !== "POST" || cached.path !== path || cached.request_digest !== digest)
        throw new WorkspaceChangeError(409,"IDEMPOTENCY_KEY_CONFLICT","Request differs");
      if (cached.source_site_id) requireRead(String(cached.source_site_id));
      requireRead(String(cached.site_id));
      return fromJson<Row>(cached.response_json);
    }
    const source = body.sourceSiteId ? yield* readSite(body.sourceSiteId) : undefined;
    yield* checkCapacity(tenantId);
    siteId = "site-" + randomBytes(12).toString("hex");
    const slug = body.slug ?? siteId;
    const duplicate = yield ["SELECT id FROM sites WHERE tenant_id=? AND slug=?",tenantId,slug];
    if (duplicate.length || ["default-site","site-default"].includes(slug)) throw new WorkspaceChangeError(422,"SLUG_DUPLICATE","Slug unavailable");
    const draft = source ? siteData(source).draft : {...createDefaultStudioSeed().site,generated:false,productIds:[]};
    if (new Set(draft.productIds).size !== draft.productIds.length || draft.productIds.some(id => !ready.has(id)))
      throw new WorkspaceChangeError(422,"VALIDATION_FAILED","Invalid source assortment");
    const readyCount = source ? Number((yield* project(source,false)).effectiveReadyProductCount) : 0;
    const reason = listingBlockers(false,draft.generated === true,readyCount,0,false)[0];
    yield ["INSERT INTO sites (tenant_id,id,slug,name,listing_state,listing_reason,auto_maintain_listing,draft_json,created_at,updated_at) VALUES (?,?,?,?,'unlisted',?,TRUE,?,?,?)",tenantId,siteId,slug,body.name,reason,JSON.stringify({...draft,template:body.template ?? draft.template}),now,now];
    yield* hostedSiteSeeds(tenantId, siteId, now);
    if (source) yield ["INSERT INTO site_product_flags (tenant_id,site_id,product_id,publication_state,featured) SELECT tenant_id,?,product_id,publication_state,featured FROM site_product_flags WHERE tenant_id=? AND site_id=?",siteId,tenantId,String(source.id)];
    revision = 1;
  } else if (action.kind === "release") {
    siteId = action.siteId;
    const row = yield* readSite(siteId);
    const rights = access.get(siteId)!;
    if (row.lifecycle_status === "archived" || (action.releaseId
        ? !rights.includes("release:rollback") || !rights.includes("site:write")
        : !rights.includes("release:publish"))) throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Release action denied");
    const current = siteData(row);
    if (current.revision !== action.revision) throw new VersionConflictError(current.revision);
    const target = current.releases.find(item => item.id === action.releaseId);
    if (action.releaseId && !target) throw new WorkspaceChangeError(404,"RELEASE_NOT_FOUND","Release unavailable");
    const detail = yield* project(row,true);
    const currentFlags = detail.productFlags as NonNullable<PatchSite["productFlags"]>;
    const draft = target
      ? {...target.site, productIds:target.selectedProductIds ?? target.site.productIds}
      : current.draft;
    const selected = draft.productIds;
    if (target && (new Set(selected).size !== selected.length || selected.some(id => !ready.has(id))))
      throw new WorkspaceChangeError(422,"VALIDATION_FAILED","Restored selection requires current ready products");
    const savedFlags = new Map(target?.productFlags?.map(flag => [flag.productId, flag]));
    const flags = target ? selected.map(productId => savedFlags.get(productId)
      ?? {productId,publicationState:"assigned" as const,featured:false}) : currentFlags;
    const ids = flags.filter(flag => ready.has(flag.productId) && flag.publicationState !== "excluded").map(flag => flag.productId);
    if (!draft.generated || !ids.length)
      throw new WorkspaceChangeError(422,"VALIDATION_FAILED","Release requires a generated draft and ready products");
    const release = {id:randomBytes(16).toString("hex"),siteId,createdAt:now,
      version:Math.max(0,...current.releases.map(r => r.version))+1,site:{...draft,productIds:ids},
      products:ids.map(id => state.products.find(p => p.id === id)!),selectedProductIds:selected,productFlags:flags};
    const history = [release,...(siteId === "site-default" ? state.releases : fromJson<StudioState["releases"]>(row.releases_json))];
    revision = current.revision + 1;
    if (target) {
      const backup = {siteId,savedAt:now,targetVersion:target.version,site:current.draft,productFlags:currentFlags};
      yield ["UPDATE sites SET restore_backup_json=? WHERE tenant_id=? AND id=?",JSON.stringify(backup),tenantId,siteId];
      yield ["DELETE FROM site_product_flags WHERE tenant_id=? AND site_id=?",tenantId,siteId];
      for (const flag of flags) yield ["INSERT INTO site_product_flags (tenant_id,site_id,product_id,publication_state,featured) VALUES (?,?,?,?,?)",
        tenantId,siteId,flag.productId,flag.publicationState,flag.featured ? 1 : 0];
      if (siteId === "site-default") state.restoreBackup = backup;
    }
    yield ["UPDATE sites SET draft_json=?,releases_json=?,site_revision=?,updated_at=? WHERE tenant_id=? AND id=?",
      JSON.stringify(draft),JSON.stringify(history),revision,now,tenantId,siteId];
    if (siteId === "site-default") {
      state.site = draft;
      state.releases = history;
      workspace.revision = revision;
      yield ["UPDATE tenant_workspaces SET state_json=?,revision=?,updated_by=?,updated_at=? WHERE tenant_id=?",
        JSON.stringify(state),revision,actorId,now,tenantId];
    }
    yield* reconcileRows([yield* readSite(siteId)],siteId);
  } else if (action.kind === "patch") {
    siteId = action.siteId;
    const row = yield* readSite(siteId);
    if (row.lifecycle_status === "archived" || !access.get(siteId)?.includes("site:write"))
      throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Site write denied");
    const current = siteData(row);
    if (current.revision !== action.revision) throw new VersionConflictError(current.revision);
    const {name,slug,productFlags = []} = action.body;
    if (slug && slug !== row.slug) {
      const duplicate = yield ["SELECT id FROM sites WHERE tenant_id=? AND slug=?",tenantId,slug];
      if (duplicate.length || ["default-site","site-default"].includes(slug))
        throw new WorkspaceChangeError(422,"SLUG_DUPLICATE","Slug unavailable");
    }
    const draft = action.body.draft ?? current.draft;
    const previous = new Set(current.draft.productIds ?? []);
    const ids = draft.productIds ?? [];
    const selected = new Set(ids);
    if (ids.length !== selected.size || ids.some(id => !previous.has(id) && !ready.has(id)) ||
        new Set(productFlags.map(f => f.productId)).size !== productFlags.length ||
        productFlags.some(f => !selected.has(f.productId)))
      throw new WorkspaceChangeError(422,"VALIDATION_FAILED","Invalid site assortment or flags");
    if ((name ?? row.name) === row.name && (slug ?? row.slug) === row.slug && isDeepStrictEqual(draft, current.draft)) {
      const detail = yield* project(row, true);
      const flags = detail.productFlags as NonNullable<PatchSite["productFlags"]>;
      const byId = new Map(flags.map(flag => [flag.productId, flag]));
      if (productFlags.every(flag => isDeepStrictEqual(flag, byId.get(flag.productId)))) return detail;
    }
    revision = current.revision + 1;
    for (const pid of previous) {
      if (!selected.has(pid)) yield ["DELETE FROM site_product_flags WHERE tenant_id=? AND site_id=? AND product_id=?",tenantId,siteId,pid];
    }
    for (const flag of productFlags) {
      yield [`INSERT INTO site_product_flags (tenant_id,site_id,product_id,publication_state,featured) VALUES (?,?,?,?,?)
        ON CONFLICT (tenant_id,site_id,product_id) DO UPDATE SET publication_state=excluded.publication_state,featured=excluded.featured`,
        tenantId,siteId,flag.productId,flag.publicationState,flag.featured ? 1 : 0];
    }
    yield ["UPDATE sites SET name=?,slug=?,draft_json=?,site_revision=?,updated_at=? WHERE tenant_id=? AND id=?",
      name ?? String(row.name),slug ?? String(row.slug),JSON.stringify(draft),revision,now,tenantId,siteId];
    if (siteId === "site-default") {
      workspace.revision = revision;
      state.site = draft;
      yield ["UPDATE tenant_workspaces SET state_json=?,revision=?,updated_by=?,updated_at=? WHERE tenant_id=?",
        JSON.stringify(state),revision,actorId,now,tenantId];
    }
    yield* reconcileRows([yield* readSite(siteId)],siteId);
  } else {
    siteId = action.siteId;
    const row = yield* readSite(siteId);
    if (!hasPermission(actor.role as Role,"site:archive")) throw new WorkspaceChangeError(403,"PERMISSION_DENIED","Manager required");
    const current = siteData(row);
    if (current.revision !== action.revision) throw new VersionConflictError(current.revision);
    const archive = action.kind === "archive";
    if (archive === (row.lifecycle_status === "archived")) return yield* project(row,true);
    if (archive) {
      const [blocked] = yield [`SELECT 1 FROM site_environments WHERE tenant_id=? AND site_id=? AND status IN ('live','degraded')
        UNION ALL SELECT 1 FROM hosted_jobs WHERE tenant_id=? AND site_id=? AND status IN ('queued','running')
        AND operation IN ('preview_stage','production_publish','production_rollback') LIMIT 1`,tenantId,siteId,tenantId,siteId];
      if (blocked) throw new WorkspaceChangeError(409,"SITE_HOSTING_ACTIVE","Unpublish before archiving");
    } else yield* checkCapacity(tenantId);
    revision = current.revision + 1;
    yield ["UPDATE sites SET lifecycle_status=?,archived_at=?,site_revision=?,updated_at=? WHERE tenant_id=? AND id=?",archive ? "archived" : current.releases.length ? "active" : "draft",archive ? now : null,revision,now,tenantId,siteId];
    if (siteId === "site-default") {
      workspace.revision = revision;
      yield ["UPDATE tenant_workspaces SET revision=?,updated_at=?,updated_by=? WHERE tenant_id=?",revision,now,actorId,tenantId];
    }
    yield* reconcileRows([yield* readSite(siteId)],siteId);
  }
  const event = {release:action.kind === "release" && action.releaseId ? "release.restored" : "release.published",patch:"site.updated",create:"site.created",archive:"site.archived",restore:"site.restored"}[action.kind];
  const meta = JSON.stringify({siteId});
  yield ["INSERT INTO audit_logs (id,tenant_id,actor_id,actor_email,actor_role,action,resource_type,resource_id,trace_id,metadata_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",randomBytes(16).toString("hex"),tenantId,actorId,String(actor.email),String(actor.role),event,"site",siteId,traceId,meta,now];
  yield ["INSERT INTO outbox_events (event_id,tenant_id,event_type,version,actor_id,trace_id,payload_json,occurred_at) VALUES (?,?,?,?,?,?,?,?)",randomBytes(16).toString("hex"),tenantId,event,revision,actorId,traceId,meta,now];
  if (action.kind === "create") access.set(siteId,siteProjection(actor.role as Role,siteId)!.permissions);
  const result = yield* project(yield* readSite(siteId),true);
  if (action.kind === "create") yield ["INSERT INTO idempotency_keys (tenant_id,idem_key,method,path,status_code,response_json,created_at,actor_id,request_digest,site_id,source_site_id) VALUES (?,?,'POST',?,201,?,?,?,?,?,?)",tenantId,action.key,action.path,JSON.stringify(result),now,actorId,action.digest,siteId,action.body.sourceSiteId ?? null];
  if (action.kind === "release") result.release = (result.releases as Row[])[0];
  return result;
}

function applySqliteOperation<T extends Row>(db: DatabaseSync, operation: Generator<Statement,T,Row[]>) {
  let step = operation.next();
  while (!step.done) {
    const [sql,...params] = step.value;
    step = operation.next(db.prepare(sql).all(...params));
  }
  return step.value;
}

async function applyPostgresOperation<T extends Row>(client: pg.PoolClient, operation: Generator<Statement,T,Row[]>) {
  let step = operation.next();
  while (!step.done) {
    const [sql,...params] = step.value;
    step = operation.next((await client.query(pgSql(sql),params)).rows);
  }
  return step.value;
}

function pgSql(sql: string) { let index = 0; return sql.replace(/\?/g, () => "$" + ++index); }

type CustomAction =
  | { kind: "policy"; enabled: boolean; ceilingMicros: number | null; timezone: string }
  | { kind: "readPolicy" }
  | { kind: "audit" }
  | { kind: "failedDiscovery"; configRef?: string; revision?: number; protocol: string; origin: string; errorCode: string }
  | { kind: "alerts" }
  | { kind: "alertsSummary" }
  | { kind: "ackAlert"; localDay: string; threshold: 80 | 100 }
  | { kind: "list" }
  | { kind: "create" | "edit"; name: string; protocol: string; baseUrl: string; apiKey?: string | null;
      defaultModelId?: string | null; supportsReasoningEffort?: boolean; reasoningEffort?: "low" | "medium" | "high" | null;
      presetModels?: string[]; configRef?: string; revision?: number }
  | { kind: "resolve"; configRef: string; revision: number; testModel?: string }
  | { kind: "resolveBatch"; configRef: string; revision: number; model: string; batch: {ref:string; index:number}; previousRevision?: number }
  | { kind: "releaseBatch"; token: string }
  | { kind: "releaseTest"; token: string }
  | { kind: "revoke" | "settings"; configRef: string; revision: number }
  | { kind: "beginEdit" | "cancelEdit"; editRef?: string; configRef: string; revision: number }
  | { kind: "price"; configRef: string; revision: number; model: string; input: number | null; output: number | null }
  | { kind: "pin"; configRef: string; revision: number; model: string; effort: "low" | "medium" | "high" | null }
  | { kind: "clearPin"; configRef: string; revision: number }
  | { kind: "consent"; configRef: string; revision: number; category: string }
  | { kind: "attempt"; configRef: string; revision: number; requested: string; returned?: string | null;
      token?: string; batchToken?: string; failedCheck?: "json_parse" | "ok_field_mismatch" | null;
      status?: "succeeded" | "failed"; errorCode?: string | null;
      inputTokens: number | null; outputTokens: number | null; batch?: { ref: string; index: number } };


type CustomInput = { tenantId: string; userId: string; action: CustomAction };

// Scale the decimal price to the smallest decimal place a finite JS number
// can represent. Integer accumulation keeps thresholds exact on both drivers.
function customPriceUnits(price: number): bigint {
  const [mantissa, exponent = "0"] = price.toString().split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  return BigInt(whole + fraction) * 10n ** BigInt(324 + Number(exponent) - fraction.length);
}

type BatchScope = {tenantId:string; userId:string; configRef:string; revision:number; batchRef:string; itemIndex:number};

// The random attempt ID binds the opaque reference to its scope after membership removal.
function batchAuditRef(scope: BatchScope, attemptId: string) {
  return createHash("sha256").update(JSON.stringify([attemptId, scope.tenantId, scope.userId,
    scope.configRef, scope.revision, scope.batchRef, scope.itemIndex])).digest("hex").slice(0, 32);
}

function* inspectBatchRetirement(scope: BatchScope): Generator<Statement,{causes:string[]},Row[]> {
  const now = new Date().toISOString();
  const [entry] = yield [`SELECT a.audit_ref,r.attempt_id FROM custom_ai_batch_entries b
    JOIN custom_ai_audit a ON a.audit_ref=b.audit_ref
    JOIN custom_ai_attempt_refs r ON r.audit_ref=a.audit_ref
    WHERE b.batch_ref=? AND b.item_index=? AND a.tenant_id=? AND a.config_ref=? AND a.revision=? AND a.expires_at>?`,
    scope.batchRef,scope.itemIndex,scope.tenantId,scope.configRef,scope.revision,now];
  if (!entry || entry.audit_ref !== batchAuditRef(scope, String(entry.attempt_id)))
    throw new AiSettingsError("CONFIG_UNAVAILABLE");
  const events = yield [`SELECT retirement_cause,secondary_cause,expires_at FROM custom_ai_audit
    WHERE tenant_id=? AND config_ref=? AND revision>=? AND retirement_cause IS NOT NULL ORDER BY revision,audit_ref`,
    scope.tenantId,scope.configRef,scope.revision];
  const causes = new Set<string>();
  for (const event of events) {
    if (String(event.expires_at) <= now) throw new AiSettingsError("CONFIG_UNAVAILABLE");
    causes.add(String(event.retirement_cause));
    if (event.secondary_cause) causes.add(String(event.secondary_cause));
  }
  if (!causes.size) {
    const [config] = yield ["SELECT revision FROM custom_ai_configs WHERE tenant_id=? AND user_id=? AND config_ref=?",
      scope.tenantId,scope.userId,scope.configRef];
    if (!config) throw new AiSettingsError("CONFIG_UNAVAILABLE");
  }
  return {causes:[...causes]};
}

function* refreshEditMarker(tenantId: string, configRef: string, now: Date): Generator<Statement,void,Row[]> {
  yield [`UPDATE custom_ai_configs SET edit_pending=CASE WHEN EXISTS (
    SELECT 1 FROM custom_ai_audit WHERE tenant_id=? AND config_ref=? AND secondary_cause='pending_edit' AND expires_at>?
  ) THEN 1 ELSE 0 END WHERE config_ref=?`,tenantId,configRef,now.toISOString(),configRef];
}

function* customOperation({ tenantId, userId, action }: CustomInput, keys?: CredentialKeys): Generator<Statement, Row, Row[]> {
  const now = new Date();
  const expires = new Date(now.getTime() + 90 * 86400000).toISOString();
  const [actor] = yield [`SELECT role FROM memberships JOIN tenants ON tenants.id=memberships.tenant_id
    WHERE tenant_id=? AND user_id=? AND memberships.status='active' AND tenants.status='active'`,tenantId,userId];
  const manager = actor && hasPermission(actor.role as Role, "tenant:manage");
  const canUse = actor && (hasPermission(actor.role as Role, "ai:generate") || (action.kind === "readPolicy" && manager));
  if (!actor || ((action.kind === "policy" || action.kind === "audit" || action.kind === "alerts" || action.kind === "alertsSummary" || action.kind === "ackAlert") ? !manager : !canUse)) {
    throw new AiSettingsError("PERMISSION_DENIED");
  }
  if (action.kind === "alerts") {
    const rows = yield ["SELECT local_day,threshold,total_usd_micros FROM custom_ai_threshold_alerts WHERE tenant_id=? ORDER BY local_day,threshold",tenantId];
    return { rows };
  }
  if (action.kind === "list") {
    const rows = yield ["SELECT config_ref,name,revision FROM custom_ai_configs WHERE tenant_id=? AND user_id=? ORDER BY name,config_ref",tenantId,userId];
    return { rows };
  }
  if (action.kind === "audit") {
    const rows = yield [`SELECT a.audit_ref, a.config_ref, NULLIF(a.endpoint_origin,'') AS endpoint_origin,
      a.requested_id, a.returned_id, a.identity_status,
      CASE WHEN t.error_code = 'TEST_RESPONSE_INVALID' AND t.reason IN ('json_parse','ok_field_mismatch')
        THEN t.reason ELSE NULL END AS failed_check
      FROM custom_ai_audit a LEFT JOIN custom_ai_attempt_refs r ON r.audit_ref=a.audit_ref
      LEFT JOIN ai_attempts t ON t.id=r.attempt_id AND t.tenant_id=a.tenant_id
      WHERE a.tenant_id=? AND a.expires_at>? AND (a.secondary_cause IS NULL OR a.secondary_cause<>'pending_edit') AND (a.retirement_cause IS NULL OR a.retirement_cause<>'credential_replaced') ORDER BY a.audit_ref`, tenantId,now.toISOString()];
    for (const row of rows) if (row.failed_check == null) delete row.failed_check;
    return { rows };
  }
  if (action.kind === "policy") {
    try {
      new Intl.DateTimeFormat("en", { timeZone: action.timezone });
    } catch {
      throw new AiSettingsError("VALIDATION_FAILED");
    }
    if (action.ceilingMicros !== null && (!Number.isSafeInteger(action.ceilingMicros) || action.ceilingMicros <= 0)) throw new AiSettingsError("VALIDATION_FAILED");
    yield [`INSERT INTO custom_ai_workspace VALUES (?,?,?,?) ON CONFLICT (tenant_id) DO UPDATE SET
      enabled=excluded.enabled,ceiling_usd_micros=excluded.ceiling_usd_micros,timezone=excluded.timezone`,
      tenantId, Number(action.enabled),action.ceilingMicros,action.timezone];
    if (!action.enabled) {
      yield ["DELETE FROM custom_ai_audit WHERE tenant_id=? AND secondary_cause='pending_edit'",tenantId];
      yield ["UPDATE custom_ai_configs SET edit_pending=0 WHERE tenant_id=? AND edit_pending=1",tenantId];
    }
    return {};
  }
  if (action.kind === "ackAlert" && !customSpendAlertAckActionSchema.safeParse(action).success) {
    throw new AiSettingsError("VALIDATION_FAILED");
  }
  const [policy] = yield ["SELECT * FROM custom_ai_workspace WHERE tenant_id=?",tenantId];
  if (action.kind === "alertsSummary" || action.kind === "ackAlert") {
    if (!policy) {
      if (action.kind === "ackAlert") throw new AiSettingsError("ALERT_NOT_ACTIVE");
      return { enabled: false, ceilingMicros: null, timezone: null, localDay: null, alerts: [] };
    }
    const timezone = policy.timezone;
    const enabled = policy.enabled === 1;
    const ceilingMicros = policy.ceiling_usd_micros === null ? null : Number(policy.ceiling_usd_micros);
    if (typeof timezone !== "string" || !timezone || (!enabled && policy.enabled !== 0) ||
        (ceilingMicros !== null && (!Number.isSafeInteger(ceilingMicros) || ceilingMicros <= 0))) {
      throw new AiSettingsError("ALERTS_UNAVAILABLE");
    }
    const localDay = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    }).format(now);
    const summary = { enabled, ceilingMicros, timezone, localDay };
    if (action.kind === "ackAlert") {
      if (action.localDay !== localDay) throw new AiSettingsError("ALERT_NOT_ACTIVE");
      const existing = yield [`SELECT threshold FROM custom_ai_alert_acks
        WHERE tenant_id=? AND user_id=? AND local_day=? AND threshold=?`, tenantId, userId, localDay, action.threshold];
      if (existing.length === 1 && existing[0].threshold === action.threshold) {
        return customSpendAlertAckResponseSchema.parse({ claimed: false, alert: null });
      }
      if (existing.length) throw new AiSettingsError("ALERTS_UNAVAILABLE");
    }
    const alerts = [];
    if (enabled && ceilingMicros !== null) {
      const rows = yield [`SELECT a.threshold FROM custom_ai_threshold_alerts a
        WHERE a.tenant_id = ? AND a.local_day = ? AND a.threshold IN (80, 100)
          AND NOT EXISTS (
            SELECT 1 FROM custom_ai_alert_acks k
            WHERE k.tenant_id = a.tenant_id AND k.user_id = ?
              AND k.local_day = a.local_day AND k.threshold = a.threshold
          )
        ORDER BY a.threshold`, tenantId, localDay, userId];
      if (rows.length) {
        const spend = yield ["SELECT spend_units FROM custom_ai_daily_spend WHERE tenant_id=? AND local_day=?", tenantId, localDay];
        const totalUnits = spend.reduce((sum, row) => {
          if (typeof row.spend_units !== "string" || !/^\d+$/.test(row.spend_units)) throw new AiSettingsError("ALERTS_UNAVAILABLE");
          return sum + BigInt(row.spend_units);
        }, 0n);
        const ceilingUnits = customPriceUnits(ceilingMicros);
        for (const { threshold } of rows) {
          if (threshold !== 80 && threshold !== 100) throw new AiSettingsError("ALERTS_UNAVAILABLE");
          if (totalUnits * 100n >= ceilingUnits * BigInt(threshold)) {
            alerts.push(customSpendAlertItemSchema.parse({ localDay, threshold, totalUsdMicros: Number(`${totalUnits}e-324`) }));
          }
        }
      }
    }
    if (action.kind === "alertsSummary") return { ...summary, alerts };
    const alert = alerts.find(item => item.threshold === action.threshold);
    if (!alert) throw new AiSettingsError("ALERT_NOT_ACTIVE");
    const inserted = yield [`INSERT INTO custom_ai_alert_acks
      (tenant_id, user_id, local_day, threshold, acknowledged_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (tenant_id, user_id, local_day, threshold) DO NOTHING
      RETURNING threshold`, tenantId, userId, localDay, action.threshold, now.toISOString()];
    if (inserted.length === 0) return customSpendAlertAckResponseSchema.parse({ claimed: false, alert: null });
    if (inserted.length !== 1 || inserted[0].threshold !== action.threshold) throw new AiSettingsError("ALERTS_UNAVAILABLE");
    return customSpendAlertAckResponseSchema.parse({ claimed: true, alert });
  }
  if (action.kind === "readPolicy") {
    return { enabled: Boolean(policy?.enabled),
      ceilingMicros: manager && policy?.ceiling_usd_micros != null ? Number(policy.ceiling_usd_micros) : null,
      timezone: manager ? policy?.timezone ?? null : null };
  }
  if (!policy?.enabled && action.kind !== "settings" && action.kind !== "revoke") throw new AiSettingsError("PERMISSION_DENIED");
  if (action.kind === "failedDiscovery") {
    if (action.errorCode === "TEST_RESPONSE_INVALID" || ("failedCheck" in action && action.failedCheck != null))
      throw new AiSettingsError("VALIDATION_FAILED");
    if (action.configRef) {
      const [owned] = yield ["SELECT revision FROM custom_ai_configs WHERE tenant_id=? AND user_id=? AND config_ref=?",tenantId,userId,action.configRef];
      if (!owned || Number(owned.revision) !== action.revision) throw new AiSettingsError("CONFIG_UNAVAILABLE");
    }
    const auditRef = randomBytes(16).toString("hex");
    const attemptId = randomBytes(16).toString("hex");
    yield ["INSERT INTO custom_ai_audit (audit_ref,tenant_id,config_ref,revision,endpoint_origin,expires_at) VALUES (?,?,?,?,?,?)",
      auditRef,tenantId,action.configRef ?? randomBytes(16).toString("hex"),action.revision ?? 0,action.origin,expires];
    yield ["INSERT INTO ai_attempts (id,tenant_id,provider,model,status,error_code,created_at) VALUES (?,?,?,'discovery','failed',?,?)",
      attemptId,tenantId,"custom:" + action.protocol,action.errorCode,now.toISOString()];
    yield ["INSERT INTO custom_ai_attempt_refs (attempt_id,audit_ref) VALUES (?,?)",attemptId,auditRef];
    return {};
  }
  if (action.kind === "releaseTest" || action.kind === "releaseBatch") throw new AiSettingsError("VALIDATION_FAILED");
  const configRef = action.kind === "create" ? randomBytes(16).toString("hex") : action.configRef;
  if (!configRef) throw new AiSettingsError("CONFIG_UNAVAILABLE");
  const [config] = yield ["SELECT * FROM custom_ai_configs WHERE tenant_id=? AND user_id=? AND config_ref=?",tenantId,userId,configRef];
  // A concurrent settings save may advance the revision while discovery is in flight.
  // Release only this request's marker, under the original owner and revision.
  if (config && action.kind === "cancelEdit" && action.editRef) {
    yield [`DELETE FROM custom_ai_audit WHERE audit_ref=? AND tenant_id=? AND config_ref=?
      AND revision=? AND secondary_cause='pending_edit'`,action.editRef,tenantId,configRef,action.revision];
    yield* refreshEditMarker(tenantId,configRef,now);
    return {};
  }
  if (action.kind !== "create" && (!config || Number(config.revision) !== action.revision)) throw new AiSettingsError("CONFIG_UNAVAILABLE");
  const revision = Number(config?.revision ?? 0);
  const context = { tenantId,userId,configRef,revision,baseUrl:String(config?.base_url),protocol:String(config?.protocol) };
  if (action.kind === "create" || action.kind === "edit") {
    if (!URL.canParse(action.baseUrl)) throw new AiSettingsError("VALIDATION_FAILED");
    const url = new URL(action.baseUrl);
    const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const keyless = action.apiKey === null || (action.apiKey === undefined && config?.encrypted_credential === null);
    if (!isLoopback && (url.protocol === "http:" || keyless)) throw new AiSettingsError("VALIDATION_FAILED");
    if (!["http:","https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
        !["openai-compatible","anthropic-messages","gemini-generate-content"].includes(action.protocol) || !action.name.trim()) throw new AiSettingsError("VALIDATION_FAILED");
    if (config?.edit_pending) yield* refreshEditMarker(tenantId,configRef,now);
    const recipientChanged = config && (action.baseUrl !== context.baseUrl || action.protocol !== context.protocol);
    const model = action.defaultModelId === undefined ? config?.default_model_id ?? null : action.defaultModelId;
    const supports = action.supportsReasoningEffort ?? Boolean(config?.supports_reasoning_effort);
    const effort = action.reasoningEffort === undefined ? (supports ? config?.reasoning_effort ?? null : null) : action.reasoningEffort;
    if (effort !== null && !supports) throw new AiSettingsError("VALIDATION_FAILED");
    const presets = action.presetModels === undefined && !recipientChanged ? String(config?.preset_models_json ?? "[]") : JSON.stringify(action.presetModels ?? []);
    if (config && !recipientChanged && action.apiKey === undefined && action.name === config.name &&
        model === config.default_model_id && supports === Boolean(config.supports_reasoning_effort) && effort === config.reasoning_effort) {
      yield ["UPDATE custom_ai_configs SET preset_models_json=? WHERE config_ref=?",presets,configRef];
      return { configRef, revision };
    }
    let candidate = action.apiKey;
    if (candidate === undefined) {
      if (!config || recipientChanged) throw new AiSettingsError("CREDENTIAL_REENTRY_REQUIRED");
      candidate = config.encrypted_credential === null ? null : openCustomCredential(context,String(config.encrypted_credential),keys);
    }
    const encrypted = candidate === null ? null : sealCustomCredential({...context, revision:revision+1, baseUrl:action.baseUrl, protocol:action.protocol},candidate,keys);
    if (config) {
      if (action.apiKey !== undefined && (candidate !== null || config.encrypted_credential !== null)) {
        yield [`INSERT INTO custom_ai_audit (audit_ref,tenant_id,config_ref,revision,endpoint_origin,retirement_cause,expires_at)
          VALUES (?,?,?,?,'','credential_replaced',?)`,randomBytes(16).toString("hex"),tenantId,configRef,revision,expires];
      }
      yield ["DELETE FROM custom_ai_pins WHERE config_ref=?",configRef];
      if (recipientChanged) {
        yield ["DELETE FROM custom_ai_consents WHERE config_ref=?",configRef];
        yield ["DELETE FROM custom_ai_prices WHERE config_ref=?",configRef];
      }
      yield [`UPDATE custom_ai_configs SET name=?, revision=?, protocol=?, base_url=?, endpoint_origin=?, encrypted_credential=? WHERE config_ref=?`,
        action.name,revision+1,action.protocol,action.baseUrl,url.origin,encrypted,configRef];
    } else {
      yield ["INSERT INTO custom_ai_configs (config_ref,tenant_id,user_id,name,revision,protocol,base_url,endpoint_origin,encrypted_credential) VALUES (?,?,?,?,?,?,?,?,?)",configRef,tenantId,userId,action.name,1,action.protocol,action.baseUrl,url.origin,encrypted];
    }
    yield ["UPDATE custom_ai_configs SET default_model_id=?,supports_reasoning_effort=?,reasoning_effort=?,preset_models_json=? WHERE config_ref=?",
      model as string | null,Number(supports),effort as string | null,presets,configRef];
    return { configRef, revision: revision + 1 };
  }
  if (action.kind === "beginEdit" || action.kind === "cancelEdit") {
    if (action.kind === "beginEdit" && action.editRef) {
      yield [`INSERT INTO custom_ai_audit (audit_ref,tenant_id,config_ref,revision,endpoint_origin,secondary_cause,expires_at)
        VALUES (?,?,?,?,'','pending_edit',?)`,action.editRef,tenantId,configRef,revision,expires];
    }
    if (action.kind === "cancelEdit") yield* refreshEditMarker(tenantId,configRef,now);
    else yield ["UPDATE custom_ai_configs SET edit_pending=1 WHERE config_ref=?",configRef];
    return {};
  }
  if (action.kind === "settings") {
    const [pin] = yield ["SELECT model_id,reasoning_effort FROM custom_ai_pins WHERE config_ref=? AND revision=?",configRef,revision];
    const consents = yield ["SELECT category FROM custom_ai_consents WHERE config_ref=? AND recipient=? ORDER BY category",configRef,context.baseUrl];
    const prices = yield ["SELECT model_id,input_usd_per_million,output_usd_per_million FROM custom_ai_prices WHERE config_ref=? ORDER BY model_id",configRef];
    return { ...context, name:config.name, hasCredential:config.encrypted_credential !== null,
      defaultModelId:config.default_model_id, supportsReasoningEffort:Boolean(config.supports_reasoning_effort),
      reasoningEffort:config.reasoning_effort, presetModels:JSON.parse(String(config.preset_models_json)), pin:pin ?? null,
      prices:prices.map(p => ({model:p.model_id,inputUsdPerMillion:p.input_usd_per_million,outputUsdPerMillion:p.output_usd_per_million})),
      consentCategories:consents.map(c => c.category) };
  }
  if (action.kind === "resolve" || action.kind === "resolveBatch") {
    let snapshot: AttemptSnapshot | undefined;
    if (action.kind === "resolveBatch") {
      const {ref,index} = action.batch;
      if (!/^[a-f0-9]{32}$/.test(ref) || !Number.isSafeInteger(index) || index < 0)
        throw new AiSettingsError("VALIDATION_FAILED");
      if (index > 0) {
        const prior = yield* inspectBatchRetirement({tenantId,userId,configRef,revision:action.previousRevision ?? 0,
          batchRef:ref,itemIndex:index-1});
        if (prior.causes.length) throw new AiSettingsError("CONFIG_UNAVAILABLE");
      }
    }
    if (action.kind === "resolveBatch" || "testModel" in action) {
      const model = action.kind === "resolveBatch" ? action.model : action.testModel;
      if (typeof model !== "string" || !model || model.length > 256) throw new AiSettingsError("VALIDATION_FAILED");
      const [price] = yield ["SELECT input_usd_per_million,output_usd_per_million FROM custom_ai_prices WHERE config_ref=? AND model_id=?",configRef,model];
      snapshot = { tenantId,userId,configRef,revision,protocol:context.protocol,endpointOrigin:String(config.endpoint_origin),
        requested:model,price,timezone:String(policy.timezone),ceilingMicros:policy.ceiling_usd_micros };
    }
    return { ...context, ...(snapshot && {snapshot}), apiKey: config.encrypted_credential === null ? null : openCustomCredential(context,String(config.encrypted_credential),keys) };
  }
  if (action.kind === "revoke") {
    yield ["INSERT INTO custom_ai_audit (audit_ref,tenant_id,config_ref,revision,endpoint_origin,retirement_cause,expires_at) VALUES (?,?,?,?,?,?,?)",
      randomBytes(16).toString("hex"),tenantId,configRef,revision,String(config.endpoint_origin),"revoked",expires];
    yield ["DELETE FROM custom_ai_configs WHERE config_ref=?",configRef];
    return {};
  }
  if (action.kind === "pin") {
    if (action.effort !== null && !config.supports_reasoning_effort) throw new AiSettingsError("VALIDATION_FAILED");
    yield [`INSERT INTO custom_ai_pins VALUES (?,?,?,?,?,?) ON CONFLICT (tenant_id,user_id,config_ref,revision)
      DO UPDATE SET model_id=excluded.model_id,reasoning_effort=excluded.reasoning_effort`,tenantId,userId,configRef,revision,action.model,action.effort];
  }
  if (action.kind === "clearPin") {
    yield ["DELETE FROM custom_ai_pins WHERE tenant_id=? AND user_id=? AND config_ref=? AND revision=?", tenantId, userId, configRef, revision];
  }
  if (action.kind === "consent") {
    yield [`INSERT INTO custom_ai_consents VALUES (?,?,?,?) ON CONFLICT (config_ref,recipient,category)
      DO UPDATE SET revision=excluded.revision`,configRef,context.baseUrl,action.category,revision];
  }
  if (action.kind === "price") {
    if ([action.input,action.output].some(p => p !== null && (!Number.isFinite(p) || p < 0))) throw new AiSettingsError("VALIDATION_FAILED");
    yield [`INSERT INTO custom_ai_prices VALUES (?,?,?,?) ON CONFLICT (config_ref,model_id)
      DO UPDATE SET input_usd_per_million=excluded.input_usd_per_million,output_usd_per_million=excluded.output_usd_per_million`,configRef,action.model,action.input,action.output];
  }
  if (action.kind === "attempt") {
    const [price] = yield ["SELECT input_usd_per_million,output_usd_per_million FROM custom_ai_prices WHERE config_ref=? AND model_id=?",configRef,action.requested];
    return yield* recordAttempt({ tenantId,userId,configRef,revision,protocol:context.protocol,
      endpointOrigin:String(config.endpoint_origin),requested:action.requested,price,timezone:String(policy.timezone),
      ceilingMicros:policy.ceiling_usd_micros },action,false,now);
  }
  return {};
}

type AttemptSnapshot = {
  tenantId: string; userId: string; configRef: string; revision: number; protocol: string;
  endpointOrigin: string; requested: string; price?: Row; timezone: string; ceilingMicros: unknown;
};

function* recordAttempt(snapshot: AttemptSnapshot, action: Extract<CustomAction,{kind:"attempt"}>, test: boolean,
  now: Date): Generator<Statement,Row,Row[]> {
  const { tenantId,userId,configRef,revision,protocol,endpointOrigin,requested,price,timezone,ceilingMicros } = snapshot;
  const expires = new Date(now.getTime() + 90 * 86400000).toISOString();
  if (action.errorCode === "TEST_RESPONSE_INVALID"
    ? !test || action.status !== "failed" || (action.failedCheck !== "json_parse" && action.failedCheck !== "ok_field_mismatch")
    : action.failedCheck != null) throw new AiSettingsError("VALIDATION_FAILED");
  if (requested.length > 256 || (!test && (action.returned?.length ?? 0) > 256) || (action.batch && !/^[a-f0-9]{32}$/.test(action.batch.ref))) throw new AiSettingsError("VALIDATION_FAILED");
  const attemptId = randomBytes(16).toString("hex");
  const auditRef = action.batch ? batchAuditRef({tenantId,userId,configRef,revision,
    batchRef:action.batch.ref,itemIndex:action.batch.index}, attemptId) : randomBytes(16).toString("hex");
  const status = action.returned?.trim() && requested !== action.returned ? "unverified model identity" : null;
  yield [`INSERT INTO custom_ai_audit (audit_ref,tenant_id,config_ref,revision,endpoint_origin,requested_id,returned_id,identity_status,expires_at)
    VALUES (?,?,?,?,?,?,?,?,?)`,auditRef,tenantId,configRef,revision,endpointOrigin,requested,action.returned ?? null,status,expires];
  const attemptStatus = action.returned?.trim() ? action.status ?? "succeeded" : "failed";
  yield [`INSERT INTO ai_attempts (id, tenant_id, provider, model, status, error_code, reason, created_at) VALUES (?,?,?,'custom',?,?,?,?)`,
    attemptId,tenantId,`custom:${protocol}`,attemptStatus,action.errorCode ?? null,action.failedCheck ?? null,now.toISOString()];
  yield ["INSERT INTO custom_ai_attempt_refs VALUES (?,?)",attemptId,auditRef];
  if (action.batch) yield ["INSERT INTO custom_ai_batch_entries VALUES (?,?,?)",action.batch.ref,action.batch.index,auditRef];

  const validTokens = (n: number | null): n is number => n !== null && Number.isSafeInteger(n) && n >= 0;
  if (action.errorCode === "PROVIDER_TIMEOUT" || price?.input_usd_per_million == null || price.output_usd_per_million == null || !validTokens(action.inputTokens) || !validTokens(action.outputTokens)) return { auditRef, spendMicros:null };
  const units = BigInt(action.inputTokens) * customPriceUnits(Number(price.input_usd_per_million)) +
    BigInt(action.outputTokens) * customPriceUnits(Number(price.output_usd_per_million));
  const spendMicros = Number(`${units}e-324`);
  if (spendMicros > Number.MAX_SAFE_INTEGER) throw new AiSettingsError("VALIDATION_FAILED");
  const day = new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
  // Workspace writes serialize within the owning repository transaction.
  const balances = yield ["SELECT user_id,spend_units FROM custom_ai_daily_spend WHERE tenant_id=? AND local_day=?",tenantId,day];
  const previous = balances.find(row => row.user_id === userId);
  const userUnits = BigInt(String(previous?.spend_units ?? "0")) + units;
  yield [`INSERT INTO custom_ai_daily_spend VALUES (?,?,?,?) ON CONFLICT (tenant_id,local_day,user_id)
    DO UPDATE SET spend_units=excluded.spend_units`,tenantId,userId,day,userUnits.toString()];
  const total = balances.reduce((sum,row) => sum + BigInt(String(row.spend_units)),units);
  for (const threshold of [80,100]) {
    if (ceilingMicros != null && total * 100n >= customPriceUnits(Number(ceilingMicros)) * BigInt(threshold)) {
      yield ["INSERT INTO custom_ai_threshold_alerts VALUES (?,?,?,?) ON CONFLICT DO NOTHING",tenantId,day,threshold,Number(`${total}e-324`)];
    }
  }
  return { auditRef, spendMicros };
}

class TestSettlements {
  private readonly pending = new Map<string,AttemptSnapshot>();

  async run(input: CustomInput, keys: CredentialKeys | undefined,
    transact: (operation: Generator<Statement,Row,Row[]>) => Promise<Row>): Promise<Row> {
    const { action } = input;
    if (action.kind === "releaseTest" || (action.kind === "attempt" && "token" in action)) {
      const token = action.token;
      const snapshot = token && this.pending.get(token);
      if (!snapshot && action.kind === "releaseTest") return {};
      if (!snapshot || snapshot.tenantId !== input.tenantId || snapshot.userId !== input.userId)
        throw new AiSettingsError("VALIDATION_FAILED");
      if (action.kind === "attempt" && (action.configRef !== snapshot.configRef || action.revision !== snapshot.revision ||
        action.requested !== snapshot.requested || action.batch)) throw new AiSettingsError("VALIDATION_FAILED");
      this.pending.delete(token);
      if (action.kind === "releaseTest") return {};
      return transact(recordAttempt(snapshot, action, true, new Date()));
    }
    const result = await transact(customOperation(input, keys));
    if (action.kind === "resolve" && "testModel" in action) {
      const token = randomBytes(32).toString("hex");
      this.pending.set(token, result.snapshot as AttemptSnapshot);
      delete result.snapshot;
      result.token = token;
    }
    return result;
  }
}

class CustomSettlements extends TestSettlements {
  private readonly batches = new Map<string, {snapshot:AttemptSnapshot; ref:string; index:number}>();

  override async run(input: CustomInput, keys: CredentialKeys | undefined,
    transact: (operation: Generator<Statement,Row,Row[]>) => Promise<Row>): Promise<Row> {
    const { action } = input;
    if (action.kind === "resolveBatch") {
      const {snapshot,...config} = await transact(customOperation(input,keys));
      const token = randomBytes(32).toString("hex");
      this.batches.set(token,{snapshot:snapshot as AttemptSnapshot,...action.batch});
      return {...config,token};
    }
    if (action.kind === "releaseBatch" || (action.kind === "attempt" && action.batchToken !== undefined)) {
      const token = action.kind === "releaseBatch" ? action.token : action.batchToken!;
      const entry = this.batches.get(token);
      if (!entry || entry.snapshot.userId !== input.userId || entry.snapshot.tenantId !== input.tenantId)
        throw new AiSettingsError("VALIDATION_FAILED");
      if (action.kind === "attempt" && (action.configRef !== entry.snapshot.configRef ||
        action.revision !== entry.snapshot.revision || action.requested !== entry.snapshot.requested ||
        action.batch?.ref !== entry.ref || action.batch?.index !== entry.index)) throw new AiSettingsError("VALIDATION_FAILED");
      this.batches.delete(token);
      if (action.kind === "releaseBatch") return {};
      try {
        return await transact(recordAttempt(entry.snapshot,action,false,new Date()));
      } catch (error) {
        this.batches.set(token,entry);
        throw error;
      }
    }
    return super.run(input,keys,transact);
  }
}

export type EnvironmentSwitch = {
  tenantId: string;
  siteId: string;
  expectedGeneration: number;
  expectedPreviousReleaseId: string | null;
  now: string;
} & (
  | { operation: "unpublish"; environment: "preview" | "production" }
  | {
      operation: "preview_stage" | "production_publish" | "production_rollback";
      jobId: string;
      leaseEpoch: number;
      releaseId: string;
      domainBindingId: string;
      domainGeneration: number;
      bundleKey: string;
      contentManifestSha256: string;
      healthCheckedAt: string;
      healthFreshUntil: string;
    }
);

// Use yield* to include the switch in the caller's ledger, job and event transaction.
export function* commitEnvironmentSwitch(input: EnvironmentSwitch): Generator<Statement, { generation: number }, Row[]> {
  const { tenantId, siteId, expectedGeneration, expectedPreviousReleaseId, now } = input;
  const conflict = () => new WorkspaceChangeError(409, "VERSION_CONFLICT", "Environment switch conflict");
  const preview = input.operation === "preview_stage";
  const environment = input.operation === "unpublish" ? input.environment : preview ? "preview" : "production";
  const where = `WHERE tenant_id=? AND site_id=? AND environment=? AND generation=?
    AND ((CAST(? AS TEXT) IS NULL AND current_release_id IS NULL) OR current_release_id=?)`;
  const pair = [tenantId, siteId, environment, expectedGeneration, expectedPreviousReleaseId, expectedPreviousReleaseId];
  let rows: Row[];
  if (input.operation === "unpublish") {
    rows = yield [`UPDATE site_environments SET current_release_id=NULL, generation=generation+1, status='unpublished',
      active_domain_binding_id=NULL, active_domain_generation=NULL, active_bundle_key=NULL, active_content_manifest_sha256=NULL,
      health_status='unobserved', health_source='none', health_checked_at=NULL, health_fresh_until=NULL,
      health_checked_generation=NULL, health_detail_code=NULL, activated_at=NULL, updated_at=? ${where} RETURNING generation`, now, ...pair];
  } else {
    const { releaseId, domainBindingId, domainGeneration, bundleKey, contentManifestSha256,
      healthCheckedAt, healthFreshUntil } = input;
    const [release] = yield [`SELECT r.kind, r.status, r.version, r.base_generation, r.base_release_id,
        r.canonical_host, r.canonical_domain_binding_id, r.approved_domain_generation, r.rollback_fast_path,
        r.fast_path_domain_generation, d.hostname, j.expected_previous_release_id
      FROM hosted_jobs j JOIN hosted_releases r
        ON r.tenant_id=j.tenant_id AND r.site_id=j.site_id AND r.id=j.target_id
      JOIN hosted_domains d ON d.tenant_id=j.tenant_id AND d.site_id=j.site_id AND d.environment=?
      WHERE j.tenant_id=? AND j.site_id=? AND j.job_id=? AND j.operation=? AND j.target_id=?
        AND j.status='running' AND j.lease_epoch=? AND j.lease_expires_at>?
        AND j.expected_generation=? AND j.expected_release_version=r.version
        AND r.bundle_key=? AND r.content_manifest_sha256=?
        AND d.id=? AND d.domain_generation=? AND d.is_primary=1 AND d.status='ready'
        AND d.ownership_verified_at IS NOT NULL AND d.tls_verified_at IS NOT NULL AND d.expires_at>?`,
      environment, tenantId, siteId, input.jobId, input.operation, releaseId, input.leaseEpoch, now,
      expectedGeneration, bundleKey, contentManifestSha256, domainBindingId, domainGeneration, now];
    if (!release || release.expected_previous_release_id !== expectedPreviousReleaseId ||
        !(Date.parse(healthCheckedAt) <= Date.parse(now) && Date.parse(now) <= Date.parse(healthFreshUntil)))
      throw conflict();
    if (preview) {
      if (release.status !== "draft") throw conflict();
    } else {
      if (release.status !== "publishing" || Number(release.base_generation) !== expectedGeneration ||
          release.base_release_id !== expectedPreviousReleaseId || release.canonical_host !== release.hostname ||
          release.canonical_domain_binding_id !== domainBindingId) throw conflict();
      if (input.operation === "production_publish") {
        if (release.kind !== "standard" || Number(release.approved_domain_generation) !== domainGeneration)
          throw conflict();
      } else if (release.kind !== "rollback" || Number(release.rollback_fast_path) !== 1 ||
                 Number(release.version) !== 1 || Number(release.fast_path_domain_generation) !== domainGeneration)
        throw conflict();
    }
    rows = yield [`UPDATE site_environments SET current_release_id=?, generation=generation+1, status='live',
      active_domain_binding_id=?, active_domain_generation=?, active_bundle_key=?, active_content_manifest_sha256=?,
      health_status='healthy', health_source='pre_commit_probe', health_checked_at=?, health_fresh_until=?,
      health_checked_generation=generation+1, health_detail_code=NULL, activated_at=?, updated_at=? ${where}
      AND EXISTS (SELECT 1 FROM hosted_jobs WHERE tenant_id=? AND site_id=? AND job_id=?
        AND status='running' AND lease_epoch=? AND lease_expires_at>?) RETURNING generation`,
      releaseId, domainBindingId, domainGeneration, bundleKey, contentManifestSha256, healthCheckedAt,
      healthFreshUntil, now, now, ...pair, tenantId, siteId, input.jobId, input.leaseEpoch, now];
  }
  if (rows.length !== 1) throw conflict();
  return { generation: Number(rows[0].generation) };
}

type DueJob = { tenantId: string; siteId: string; jobId: string; operation: "asset_validate" | "domain_verify" | "preview_stage" | "production_publish" | "production_rollback" };
const dueJobSql = `SELECT tenant_id AS "tenantId",site_id AS "siteId",job_id AS "jobId",operation
  FROM hosted_jobs WHERE operation IN ('asset_validate','domain_verify','preview_stage','production_publish','production_rollback')
  AND ((status='queued' AND next_run_at<=?) OR
       (status='running' AND (lease_expires_at IS NULL OR lease_expires_at<=?)))
  ORDER BY next_run_at,tenant_id,site_id,job_id LIMIT 1`;

export interface Repository {
  nextHostedJob(now: string): Promise<DueJob | undefined>;
  commitEnvironmentSwitch(input: EnvironmentSwitch): Promise<{ generation: number }>;
  readonly mediaRoot?:string;
  mediaTransaction<T extends Row>(site:{tenantId:string}, operation:Generator<Statement,T,Row[]>):Promise<T>;
  hosting(input: HostingInput): Promise<HostingResult>;
  recordRetirementProgress(progress: RetirementProgress): Promise<void>;
  inspectCustomBatchRetirement(scope: BatchScope): Promise<{causes:string[]}>;
  customAi(input: CustomInput, keys?: CredentialKeys): Promise<Row>;
  getSiteGenerationDraft(tenantId: string, siteId: string, userId: string): Promise<StudioState["site"] | undefined>;
  listSiteRoles(tenantId: string,userId: string): Promise<SiteRoleView[]>;
  siteRegistry(input: RegistryInput): Promise<Row>;
  siteGrant(input: GrantInput): Promise<Record<string, unknown>>;
  readonly driver: "sqlite" | "postgres";
  close(): Promise<void>;
  registerUserWithTenant(input: {
    email: string;
    password: string;
    displayName: string;
    tenantName: string;
  }): Promise<{ user: Omit<UserRecord, "passwordHash">; tenant: TenantRecord; role: Role }>;
  authenticateUser(email: string, password: string): Promise<{
    user: Omit<UserRecord, "passwordHash">;
    memberships: Array<{ tenant: TenantRecord; role: Role }>;
  } | null>;
  ensureDemoAccount(): Promise<{
    user: Omit<UserRecord, "passwordHash">;
    tenant: TenantRecord;
    role: Role;
  }>;
  createSession(userId: string, tenantId: string, ttlMs?: number): Promise<string>;
  resolveSession(rawToken: string): Promise<SessionContext | null>;
  deleteSession(rawToken: string): Promise<void>;
  getMembership(tenantId: string, userId: string): Promise<MembershipRecord | null>;
  upsertMemberRole(input: {
    tenantId: string;
    email: string;
    displayName?: string;
    password?: string;
    role: Role;
  }): Promise<{ userId: string; email: string; displayName: string; role: Role }>;
  getTenant(tenantId: string): Promise<TenantRecord | null>;
  removeMembership(tenantId: string, userId: string): Promise<void>;
  getAiModelPreference(scope: AiModelPreferenceScope): Promise<AiModelPreference | null>;
  // Call once per single or whole batch after authorization and model eligibility validation.
  // Start transport only after this transaction commits; never resolve a model from a stored pin.
  acceptAiModelPreference(input: AiModelAcceptance): Promise<void>;
  // Internal settings read; keep AI configuration out of generic tenant/identity responses.
  getTenantAiSettings(tenantId: string): Promise<StoredTenantAiSettings | null>;
  saveTenantAiSettings(tenantId: string, settings: StoredTenantAiSettings, defaultModel?: string | null): Promise<void>;
  getTenantDefaultModel(tenantId: string): Promise<string | undefined>;
  setTenantDefaultModel(tenantId: string, model: string | undefined, expectedRoute?: Pick<StoredTenantAiSettings, "provider" | "region"> | null): Promise<boolean>;
  updateTenantBudget(
    tenantId: string,
    patch: { dailyBudgetUsdMicros?: number; aiCircuitOpen?: boolean },
  ): Promise<TenantRecord>;
  getWorkspace(tenantId: string): Promise<WorkspaceSnapshot>;
  saveWorkspace(input: {
    tenantId: string;
    expectedRevision?: number;
    legacyWrite?: boolean;
    state: StudioState;
    actorId: string;
    eventType: string;
    traceId: string;
  }): Promise<WorkspaceSnapshot>;
  getIdempotencyRecord(
    tenantId: string,
    idemKey: string,
  ): Promise<{ method: string; path: string; statusCode: number; response: unknown; actorId?: string; digest?: string; sourceSiteId?: string } | null>;
  saveIdempotencyRecord(input: {
    tenantId: string;
    idemKey: string;
    method: string;
    path: string;
    statusCode: number;
    response: unknown;
    actorId?: string;
    digest?: string;
  }): Promise<void>;
  appendAudit(entry: Omit<AuditEntry, "id" | "createdAt">): Promise<AuditEntry>;
  listAuditLogs(tenantId: string, limit?: number): Promise<AuditEntry[]>;
  getTodayAiSpendMicros(tenantId: string): Promise<number>;
  recordAiAttempt(input: {
    tenantId: string;
    provider: string;
    model: string;
    status: "succeeded" | "failed";
    errorCode?: string;
    reason?: string;
    inputTokens: number;
    outputTokens: number;
    estimatedUsdMicros: number;
    pricing?: ModelPrice;
  }): Promise<void>;
  createSuggestion(input: Omit<Suggestion, "id" | "createdAt">,
    audit?: Omit<AuditEntry, "id" | "createdAt" | "resourceId">): Promise<Suggestion>;
  listSuggestions(tenantId: string, limit?: number): Promise<Suggestion[]>;
  getSuggestion(tenantId: string, suggestionId: string): Promise<Suggestion | null>;
  updateSuggestionStatus(input: {
    tenantId: string;
    suggestionId: string;
    reviewStatus: Suggestion["reviewStatus"];
    previousValue?: string;
    previousStatus?: ProductStatus;
    decidedBy: string;
  }): Promise<Suggestion>;

  // P1-A Shopify Connector
  saveShopifyConnection(input: {
    tenantId: string;
    shopDomain: string;
    encryptedToken?: string;
    maskedToken: string;
    encryptedWebhookSecret?: string;
    sandboxMode: boolean;
  }): Promise<ShopifyConnectionView>;
  getShopifyConnection(tenantId: string): Promise<StoredShopifyConnection | null>;
  touchShopifyLastSynced(tenantId: string, iso: string): Promise<void>;
  listShopifyMappings(tenantId: string): Promise<ShopifyProductMapping[]>;
  upsertShopifyMappings(
    tenantId: string,
    mappings: Array<Omit<ShopifyProductMapping, "id">>,
  ): Promise<ShopifyProductMapping[]>;
  recordShopifyWebhookJob(input: {
    tenantId: string;
    webhookId: string;
    topic: string;
    status: ShopifyWebhookJob["status"];
    attempts: number;
    lastError?: string;
    nextRetryAt?: string;
    payloadSummary: string;
    payload: unknown;
  }): Promise<{ job: ShopifyWebhookJob; duplicate: boolean }>;
  updateShopifyWebhookJob(input: {
    tenantId: string;
    jobId: string;
    status: ShopifyWebhookJob["status"];
    attempts: number;
    lastError?: string;
    nextRetryAt?: string;
  }): Promise<ShopifyWebhookJob | null>;
  listShopifyWebhookJobs(tenantId: string, limit?: number, visible?: Set<string>): Promise<ShopifyWebhookJob[]>;
  getShopifyWebhookJobPayload(
    tenantId: string,
    jobId: string,
  ): Promise<{ job: ShopifyWebhookJob; payload: unknown } | null>;

  // P1-B Background Scheduler
  getSchedulerConfig(tenantId: string): Promise<SchedulerConfig>;
  saveSchedulerConfig(
    tenantId: string,
    config: SchedulerConfig,
  ): Promise<SchedulerConfig>;
  listListingSourceTenants(): Promise<string[]>;
  reconcileStoredListing(tenantId: string): Promise<void>;
  listEnabledScheduledTenants(): Promise<string[]>;
}

// ===== 1. SQLite Repository =====

// Keep native handles rooted even when an unresolved provider promise has no event-loop handle.
const liveEditLocks = new Set<DatabaseSync>();

export class SqliteRepository implements Repository {
  readonly driver = "sqlite" as const;
  readonly mediaRoot?:string;
  private readonly filePath?: string;
  private readonly editLocks = new Map<string, DatabaseSync>();

  private readonly implicitEdits = new Map<string,string>();

  private editLockPath(ref: string) {
    if (!this.filePath || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(ref))
      throw new AiSettingsError("VALIDATION_FAILED");
    return this.filePath + ".edit-" + ref;
  }

  private acquireEditLock(ref: string) {
    const lock = new DatabaseSync(this.editLockPath(ref));
    try { lock.exec("BEGIN EXCLUSIVE"); } catch (error) { lock.close(); throw error; }
    liveEditLocks.add(lock);
    this.editLocks.set(ref, lock);
  }

  private releaseEditLock(ref: string) {
    const lock = this.editLocks.get(ref);
    if (!lock) return;
    lock.close();
    liveEditLocks.delete(lock);
    this.editLocks.delete(ref);
    rmSync(this.editLockPath(ref), {force:true});
  }

  // SQLite releases this separate file's exclusive lock on process death.
  // Probing it never claims the main database's writer lock during discovery.
  private editOwnerAlive(ref: string) {
    const path = this.editLockPath(ref);
    if (!existsSync(path)) return false;
    const probe = new DatabaseSync(path);
    try {
      probe.exec("BEGIN EXCLUSIVE");
    } catch (error) {
      if ((error as {errcode?:number}).errcode === 5) return true; // SQLITE_BUSY
      throw error;
    } finally { probe.close(); }
    rmSync(path, {force:true});
    return false;
  }

  // Caller holds BEGIN IMMEDIATE so marker publication and retirement cannot race.
  private reconcileEditOwners(owner?: {tenantId:string; userId:string}) {
    if (!this.filePath) return;
    const markers = this.db.prepare(`SELECT audit_ref,config_ref FROM custom_ai_audit
      WHERE secondary_cause='pending_edit'` + (owner ? " AND config_ref IN (SELECT config_ref FROM custom_ai_configs WHERE tenant_id=? AND user_id=?)" : ""))
      .all(...(owner ? [owner.tenantId,owner.userId] : []));
    for (const marker of markers) {
      if (!this.editOwnerAlive(String(marker.audit_ref)))
        this.db.prepare("DELETE FROM custom_ai_audit WHERE audit_ref=? AND secondary_cause='pending_edit'").run(marker.audit_ref);
    }
    // Also repair a flag left behind when the expiry sweep already removed its marker.
    this.db.prepare(`UPDATE custom_ai_configs SET edit_pending=0 WHERE edit_pending=1 AND NOT EXISTS (
      SELECT 1 FROM custom_ai_audit a WHERE a.config_ref=custom_ai_configs.config_ref AND a.secondary_cause='pending_edit'
    )` + (owner ? " AND tenant_id=? AND user_id=?" : "")).run(...(owner ? [owner.tenantId,owner.userId] : []));
  }

  readonly db: DatabaseSync;
  async getSiteGenerationDraft(tenantId: string, siteId: string, userId: string) {
    return generationDraft(this.db.prepare(generationTargetSql).get(tenantId,siteId,userId));
  }
  async listSiteRoles(tenantId: string,userId: string) {
    return visibleRoles(this.db.prepare(visibleRolesSql).all(tenantId,userId));
  }
  async listListingSourceTenants() {
    // Purge expired metadata on the periodic scan, even for idle workspaces.
    this.db.prepare("DELETE FROM custom_ai_audit WHERE expires_at<=?").run(new Date().toISOString());
    const rows = this.db.prepare("SELECT tenant_id FROM site_listing_sources ORDER BY tenant_id").all();
    return rows.map(row => String(row.tenant_id));
  }

  async reconcileStoredListing(tenantId: string) {
    const operation = registryOperation({tenantId, actorId:"system:scheduler", traceId:randomBytes(16).toString("hex"), action:{kind:"scheduled"}});
    await this.runSiteOperation({tenantId}, operation);
  }

  async siteRegistry(input: RegistryInput) {
    if (["list","detail","manifest"].includes(input.action.kind)) await this.runSiteOperation(input,registryOperation({...input,action:{kind:"initialize"}}));
    return this.runSiteOperation(input,registryOperation(input)); }

  async inspectCustomBatchRetirement(scope: BatchScope) {
    return this.runSiteOperation(scope, inspectBatchRetirement(scope));
  }

  private readonly testSettlements = new CustomSettlements();

  async customAi(input: CustomInput, keys?: CredentialKeys) {
    if (input.action.kind === "alertsSummary") return this.runSiteOperation(input, customOperation(input), true);
    if (input.action.kind === "ackAlert") return this.runSiteOperation(input, customOperation(input), false);
    const {action} = input;
    if (this.filePath && (action.kind === "edit" ||
      ((action.kind === "beginEdit" || action.kind === "cancelEdit") && action.editRef === undefined))) {
      // The legacy API exposes one pending edit per owner/config revision on this connection.
      const scope = JSON.stringify([input.tenantId,input.userId,action.configRef,action.revision]);
      const active = this.implicitEdits.get(scope);
      if (action.kind === "beginEdit") {
        const ref = randomUUID();
        this.acquireEditLock(ref);
        try {
          const begin: CustomInput = {...input,action:{...action,editRef:ref}};
          function* mark(): Generator<Statement,Row,Row[]> {
            if (active) yield ["DELETE FROM custom_ai_audit WHERE audit_ref=? AND secondary_cause='pending_edit'",active];
            return yield* customOperation(begin,keys);
          }
          const result = this.applyTransaction(mark());
          this.implicitEdits.set(scope, ref);
          if (active) this.releaseEditLock(active);
          return result;
        } catch (error) {
          this.releaseEditLock(ref);
          throw error;
        }
      }
      if (active && (action.kind === "edit" || action.kind === "cancelEdit") && action.configRef && action.revision !== undefined) {
        const cancel: CustomInput = {...input,action:{kind:"cancelEdit",configRef:action.configRef,revision:action.revision,editRef:active}};
        // A rejected commit rolls back the marker removal along with the settings change.
        function* settle(): Generator<Statement,Row,Row[]> {
          const result = yield* customOperation(cancel,keys);
          return action.kind === "edit" ? yield* customOperation(input,keys) : result;
        }
        const result = this.applyTransaction(settle());
        this.implicitEdits.delete(scope);
        this.releaseEditLock(active);
        return result;
      }
    }
    const fileEdit = this.filePath && (action.kind === "beginEdit" || action.kind === "cancelEdit");
    if (!fileEdit || !action.editRef) return this.testSettlements.run(input, keys, op => this.runSiteOperation(input, op));
    const ref = action.editRef;
    if (action.kind === "beginEdit") {
      this.acquireEditLock(ref);
    }
    try {
      return await this.testSettlements.run(input, keys, op => this.runSiteOperation(input, op));
    } catch (error) {
      if (action.kind === "beginEdit") this.releaseEditLock(ref);
      throw error;
    } finally {
      if (action.kind === "cancelEdit") this.releaseEditLock(ref);
    }
  }

  async recordRetirementProgress(progress: RetirementProgress) {
    await this.runSiteOperation(progress, saveRetirementProgress(progress));
  }

  async nextHostedJob(now: string) {
    return this.db.prepare(dueJobSql).get(now, now) as DueJob | undefined;
  }
  async mediaTransaction<T extends Row>(site:{tenantId:string}, operation:Generator<Statement,T,Row[]>) {
    return this.runSiteOperation(site,operation);
  }
  async commitEnvironmentSwitch(input: EnvironmentSwitch) {
    return this.runSiteOperation(input, commitEnvironmentSwitch(input));
  }

  async hosting(input: HostingInput) {
    return this.runSiteOperation(input, hostingOperation(input,visibleRolesSql,visibleRoles), input.method === "GET");
  }

  async siteGrant(input: GrantInput) { return this.runSiteOperation(input,grantOperation(input)); }

  private async runSiteOperation<T extends Row>(input: {tenantId:string}, operation: Generator<Statement,T,Row[]>, snapshotRead = false) {
    return this.applyTransaction(operation, snapshotRead);
  }

  private applyTransaction<T extends Row>(operation: Generator<Statement,T,Row[]>, snapshotRead = false) {
    this.db.exec(snapshotRead ? "BEGIN" : "BEGIN IMMEDIATE");
    try {
      const result = applySqliteOperation(this.db,operation);
      this.db.exec("COMMIT");
      return result;
    } catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }

  constructor(dbPath = ":memory:") {
    if (dbPath !== ":memory:") {
      mkdirSync(dirname(resolve(dbPath)), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    try {
      migrateSqlite(this.db);
      if (dbPath !== ":memory:") {
        this.filePath = realpathSync(dbPath);
        this.mediaRoot = this.filePath + ".hosted-media";
        this.db.exec("BEGIN IMMEDIATE");
        this.reconcileEditOwners();
        this.db.exec("COMMIT");
      }
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  async close(): Promise<void> {
    if (this.implicitEdits.size) {
      const refs = this.implicitEdits.values();
      function* abandon(): Generator<Statement,Row,Row[]> {
        for (const ref of refs) {
          const [marker] = yield ["DELETE FROM custom_ai_audit WHERE audit_ref=? AND secondary_cause='pending_edit' RETURNING tenant_id,config_ref",ref];
          if (marker) yield* refreshEditMarker(String(marker.tenant_id),String(marker.config_ref),new Date());
        }
        return {};
      }
      this.applyTransaction(abandon());
      this.implicitEdits.clear();
    }
    for (const ref of this.editLocks.keys()) this.releaseEditLock(ref);
    this.db.close();
  }

  private mapTenant(row: Record<string, unknown>): TenantRecord {
    return {
      id: String(row.id),
      name: String(row.name),
      slug: String(row.slug),
      status: String(row.status),
      dailyBudgetUsdMicros: Number(row.daily_budget_usd_micros),
      aiCircuitOpen: Boolean(row.ai_circuit_open),
      createdAt: String(row.created_at),
    };
  }

  async registerUserWithTenant(input: {
    email: string;
    password: string;
    displayName: string;
    tenantName: string;
  }) {
    const email = input.email.trim().toLowerCase();
    const existing = this.db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(email);
    if (existing) {
      throw new Error("该邮箱已注册，请直接登录");
    }
    const now = new Date().toISOString();
    const userId = `usr_${randomBytes(8).toString("hex")}`;
    const tenantId = `ten_${randomBytes(8).toString("hex")}`;
    const slugBase =
      input.tenantName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "studio";
    const slug = `${slugBase}-${randomBytes(3).toString("hex")}`;
    const seed = createDefaultStudioSeed();
    seed.site.brand = input.tenantName.trim().slice(0, 40) || seed.site.brand;

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .run(userId, email, input.displayName.trim(), hashPassword(input.password), now);
      this.db
        .prepare(
          "INSERT INTO tenants (id, name, slug, status, daily_budget_usd_micros, ai_circuit_open, created_at, updated_at) VALUES (?, ?, ?, 'active', 2000000, 0, ?, ?)",
        )
        .run(tenantId, input.tenantName.trim(), slug, now, now);
      this.db
        .prepare(
          "INSERT INTO memberships (id, tenant_id, user_id, role, status, created_at) VALUES (?, ?, ?, 'owner', 'active', ?)",
        )
        .run(`mbr_${randomBytes(8).toString("hex")}`, tenantId, userId, now);
      this.db
        .prepare(
          "INSERT INTO tenant_workspaces (tenant_id, revision, state_json, updated_by, updated_at) VALUES (?, 1, ?, ?, ?)",
        )
        .run(tenantId, JSON.stringify(seed), userId, now);
      this.db.prepare(`INSERT INTO sites (tenant_id, id, slug, name, draft_json, releases_json, created_at, updated_at)
        VALUES (?, 'site-default', 'default-site', ?, ?, ?, ?, ?)`)
        .run(tenantId, seed.site.brand, JSON.stringify(seed.site), JSON.stringify(seed.releases), now, now);
      for (const [sql, ...params] of hostedSiteSeeds(tenantId, "site-default", now)) {
        this.db.prepare(sql).run(...params);
      }
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }

    return {
      user: {
        id: userId,
        email,
        displayName: input.displayName.trim(),
        createdAt: now,
      },
      tenant: {
        id: tenantId,
        name: input.tenantName.trim(),
        slug,
        status: "active",
        dailyBudgetUsdMicros: 2_000_000,
        aiCircuitOpen: false,
        createdAt: now,
      },
      role: "owner" as const,
    };
  }

  async authenticateUser(email: string, password: string) {
    const cleanEmail = email.trim().toLowerCase();
    const userRow = this.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(cleanEmail) as Record<string, unknown> | undefined;
    if (!userRow || !verifyPassword(password, String(userRow.password_hash))) {
      return null;
    }
    const rows = this.db
      .prepare(
        `SELECT m.role, t.* FROM memberships m
         JOIN tenants t ON t.id = m.tenant_id
         WHERE m.user_id = ? AND m.status = 'active' AND t.status = 'active'
         ORDER BY m.created_at ASC`,
      )
      .all(String(userRow.id)) as Array<Record<string, unknown>>;

    return {
      user: {
        id: String(userRow.id),
        email: String(userRow.email),
        displayName: String(userRow.display_name),
        createdAt: String(userRow.created_at),
      },
      memberships: rows.map((r) => ({
        tenant: this.mapTenant(r),
        role: String(r.role) as Role,
      })),
    };
  }

  async ensureDemoAccount() {
    const demoEmail = "demo@atelier-noma.local";
    const userRow = this.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(demoEmail) as Record<string, unknown> | undefined;
    if (!userRow) {
      return this.registerUserWithTenant({
        email: demoEmail,
        password: "demo-local-password-2026",
        displayName: "Miko (Demo Owner)",
        tenantName: "Atelier Noma",
      });
    }
    const row = this.db
      .prepare(
        `SELECT m.role, t.* FROM memberships m
         JOIN tenants t ON t.id = m.tenant_id
         WHERE m.user_id = ? LIMIT 1`,
      )
      .get(String(userRow.id)) as Record<string, unknown>;
    return {
      user: {
        id: String(userRow.id),
        email: String(userRow.email),
        displayName: String(userRow.display_name),
        createdAt: String(userRow.created_at),
      },
      tenant: this.mapTenant(row),
      role: String(row.role) as Role,
    };
  }

  async createSession(userId: string, tenantId: string, ttlMs = 7 * 86_400_000): Promise<string> {
    const rawToken = `bhs_${randomBytes(24).toString("hex")}`;
    const now = new Date();
    const expires = new Date(now.getTime() + ttlMs);
    this.db
      .prepare(
        "INSERT INTO sessions (token_hash, user_id, tenant_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        hashSessionToken(rawToken),
        userId,
        tenantId,
        expires.toISOString(),
        now.toISOString(),
      );
    return rawToken;
  }

  async resolveSession(rawToken: string): Promise<SessionContext | null> {
    const row = this.db
      .prepare(
        `SELECT s.expires_at, u.id AS u_id, u.email AS u_email, u.display_name AS u_name, u.created_at AS u_created,
                m.role AS m_role, m.status AS m_status,
                t.*
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         JOIN tenants t ON t.id = s.tenant_id
         JOIN memberships m ON m.tenant_id = s.tenant_id AND m.user_id = s.user_id
         WHERE s.token_hash = ?`,
      )
      .get(hashSessionToken(rawToken)) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (String(row.m_status) !== "active") return null;
    if (Date.parse(String(row.expires_at)) <= Date.now()) return null;
    return {
      user: {
        id: String(row.u_id),
        email: String(row.u_email),
        displayName: String(row.u_name),
        createdAt: String(row.u_created),
      },
      tenant: this.mapTenant(row),
      role: String(row.m_role) as Role,
    };
  }

  async deleteSession(rawToken: string): Promise<void> {
    this.db
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .run(hashSessionToken(rawToken));
  }

  async getMembership(tenantId: string, userId: string): Promise<MembershipRecord | null> {
    const row = this.db
      .prepare(
        "SELECT * FROM memberships WHERE tenant_id = ? AND user_id = ? AND status = 'active'",
      )
      .get(tenantId, userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      userId: String(row.user_id),
      role: String(row.role) as Role,
      status: String(row.status),
    };
  }

  async upsertMemberRole(input: {
    tenantId: string;
    email: string;
    displayName?: string;
    password?: string;
    role: Role;
  }) {
    const email = input.email.trim().toLowerCase();
    const now = new Date().toISOString();
    let userRow = this.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email) as Record<string, unknown> | undefined;
    let userId: string;
    let displayName: string;
    if (!userRow) {
      userId = `usr_${randomBytes(8).toString("hex")}`;
      displayName = input.displayName?.trim() || email.split("@")[0];
      this.db
        .prepare(
          "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .run(userId, email, displayName, hashPassword(newMemberPassword(input.password)), now);
    } else {
      userId = String(userRow.id);
      displayName = String(userRow.display_name);
    }
    this.db
      .prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, role, status, created_at)
         VALUES (?, ?, ?, ?, 'active', ?)
         ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = excluded.role, status = 'active'`,
      )
      .run(`mbr_${randomBytes(8).toString("hex")}`, input.tenantId, userId, input.role, now);
    return { userId, email, displayName, role: input.role };
  }

  async removeMembership(tenantId: string, userId: string): Promise<void> {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.reconcileEditOwners({tenantId,userId});
      this.db.prepare("DELETE FROM memberships WHERE tenant_id = ? AND user_id = ?").run(tenantId, userId);
      // Expire rather than delete sessions, preserving records for retention.
      const now = new Date().toISOString();
      this.db.prepare("UPDATE sessions SET expires_at = ? WHERE tenant_id = ? AND user_id = ? AND expires_at > ?")
        .run(now, tenantId, userId, now);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async getTenantAiSettings(tenantId: string): Promise<StoredTenantAiSettings | null> {
    const row = this.db.prepare("SELECT provider, region, encrypted_credential FROM tenant_ai_settings WHERE tenant_id = ?").get(tenantId);
    return row ? { provider: String(row.provider), region: String(row.region), encryptedCredential: String(row.encrypted_credential) } : null;
  }

  async saveTenantAiSettings(tenantId: string, settings: StoredTenantAiSettings, defaultModel?: string | null): Promise<void> {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.prepare("INSERT INTO tenant_ai_settings (tenant_id, provider, region, encrypted_credential) VALUES (?, ?, ?, ?) ON CONFLICT (tenant_id) DO UPDATE SET provider = excluded.provider, region = excluded.region, encrypted_credential = excluded.encrypted_credential")
        .run(tenantId, settings.provider, settings.region, settings.encryptedCredential);
      if (defaultModel !== undefined) this.db.prepare("UPDATE tenants SET default_model = ? WHERE id = ?").run(defaultModel, tenantId);
      this.db.exec("COMMIT");
    } catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }

  async getTenantDefaultModel(tenantId: string): Promise<string | undefined> {
    const row = this.db.prepare("SELECT default_model FROM tenants WHERE id = ?").get(tenantId);
    return row?.default_model == null ? undefined : String(row.default_model);
  }

  async getAiModelPreference(scope: AiModelPreferenceScope): Promise<AiModelPreference | null> {
    const row = this.db.prepare("SELECT model_id, display_name FROM ai_model_preferences WHERE tenant_id = ? AND user_id = ? AND provider = ? AND region = ?")
      .get(scope.tenantId, scope.userId, scope.provider, scope.region);
    return row ? { ...scope, modelId: String(row.model_id), displayName: String(row.display_name) } : null;
  }

  async setTenantDefaultModel(tenantId: string, model: string | undefined, expectedRoute?: Pick<StoredTenantAiSettings, "provider" | "region"> | null): Promise<boolean> {
    if (model !== undefined && (typeof model !== "string" || !model.trim())) throw new Error("Invalid default model");
    if (expectedRoute === undefined) {
      return this.db.prepare("UPDATE tenants SET default_model = ? WHERE id = ?").run(model ?? null, tenantId).changes > 0;
    }
    return this.db.prepare(`UPDATE tenants SET default_model = ? WHERE id = ? AND (
      (? IS NULL AND NOT EXISTS (SELECT 1 FROM tenant_ai_settings WHERE tenant_id = tenants.id)) OR
      EXISTS (SELECT 1 FROM tenant_ai_settings WHERE tenant_id = tenants.id AND provider = ? AND region = ?))`)
      .run(model ?? null, tenantId, expectedRoute?.provider ?? null, expectedRoute?.provider ?? null, expectedRoute?.region ?? null).changes > 0;
  }

  async acceptAiModelPreference(input: AiModelAcceptance): Promise<void> {
    validateModelAcceptance(input);
    await orderAiModelPreference(this, input, write => this.commitAiModelPreference(input, write));
  }

  private async commitAiModelPreference(input: AiModelAcceptance, writePreference: boolean): Promise<void> {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const tenant = this.db.prepare("SELECT t.* FROM tenants t JOIN memberships m ON m.tenant_id = t.id WHERE t.id = ? AND m.user_id = ? AND m.status = 'active' AND t.status = 'active'")
        .get(input.tenantId, input.userId);
      if (!tenant) throw new AiModelAcceptanceError("MEMBERSHIP_REQUIRED");
      if (tenant.ai_circuit_open) throw new AiModelAcceptanceError("AI_CIRCUIT_OPEN");
      const spend = this.db.prepare("SELECT COALESCE(SUM(estimated_usd_micros), 0) AS total FROM ai_attempts WHERE tenant_id = ? AND created_at >= ?")
        .get(input.tenantId, new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");
      if (Number(spend?.total) >= Number(tenant.daily_budget_usd_micros)) throw new AiModelAcceptanceError("BUDGET_EXCEEDED");
      if (writePreference && input.model !== undefined) {
        this.db.prepare("INSERT INTO ai_model_preferences (tenant_id, user_id, provider, region, model_id, display_name) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (tenant_id, user_id, provider, region) DO UPDATE SET model_id = excluded.model_id, display_name = excluded.display_name")
          .run(input.tenantId, input.userId, input.provider, input.region, input.model.modelId, input.model.displayName);
      } else if (writePreference) {
        this.db.prepare("DELETE FROM ai_model_preferences WHERE tenant_id = ? AND user_id = ? AND provider = ? AND region = ?")
          .run(input.tenantId, input.userId, input.provider, input.region);
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async getTenant(tenantId: string): Promise<TenantRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM tenants WHERE id = ?")
      .get(tenantId) as Record<string, unknown> | undefined;
    return row ? this.mapTenant(row) : null;
  }

  async updateTenantBudget(
    tenantId: string,
    patch: { dailyBudgetUsdMicros?: number; aiCircuitOpen?: boolean },
  ): Promise<TenantRecord> {
    const cur = await this.getTenant(tenantId);
    if (!cur) throw new Error("租户不存在");
    const nextBudget = patch.dailyBudgetUsdMicros ?? cur.dailyBudgetUsdMicros;
    const nextCircuit = patch.aiCircuitOpen ?? cur.aiCircuitOpen;
    this.db
      .prepare(
        "UPDATE tenants SET daily_budget_usd_micros = ?, ai_circuit_open = ?, updated_at = ? WHERE id = ?",
      )
      .run(nextBudget, nextCircuit ? 1 : 0, new Date().toISOString(), tenantId);
    return (await this.getTenant(tenantId))!;
  }

  async getWorkspace(tenantId: string): Promise<WorkspaceSnapshot> {
    const row = this.db
      .prepare("SELECT * FROM tenant_workspaces WHERE tenant_id = ?")
      .get(tenantId) as Record<string, unknown> | undefined;
    if (!row) throw new Error("租户工作区不存在");
    return {
      tenantId,
      revision: Number(row.revision),
      state: stateSchema.parse(JSON.parse(String(row.state_json))),
      updatedBy: row.updated_by ? String(row.updated_by) : null,
      updatedAt: String(row.updated_at),
    };
  }

  async saveWorkspace(input: {
    tenantId: string;
    expectedRevision?: number;
    legacyWrite?: boolean;
    state: StudioState;
    actorId: string;
    eventType: string;
    traceId: string;
  }): Promise<WorkspaceSnapshot> {
    let validated = stateSchema.parse(input.state);
    const now = new Date().toISOString();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const cur = this.db
        .prepare("SELECT revision,state_json FROM tenant_workspaces WHERE tenant_id = ?")
        .get(input.tenantId) as Record<string, unknown> | undefined;
      if (!cur) throw new Error("租户工作区不存在");
      if (input.legacyWrite) validated = authorizeLegacySave(this.db.prepare(visibleRolesSql).all(input.tenantId,input.actorId), JSON.parse(String(cur.state_json)),validated);
      const currentRev = Number(cur.revision);
      if (
        input.expectedRevision !== undefined &&
        input.expectedRevision !== currentRev
      ) {
        throw new VersionConflictError(currentRev);
      }
      const nextRev = currentRev + 1;
      this.db.prepare("UPDATE sites SET site_revision=?,draft_json=?,releases_json=?,restore_backup_json=?,updated_at=? WHERE tenant_id=? AND id='site-default'")
        .run(nextRev,JSON.stringify(validated.site),JSON.stringify(validated.releases),validated.restoreBackup ? JSON.stringify(validated.restoreBackup) : null,now,input.tenantId);
      this.db
        .prepare(
          "UPDATE tenant_workspaces SET revision = ?, state_json = ?, updated_by = ?, updated_at = ? WHERE tenant_id = ?",
        )
        .run(nextRev, JSON.stringify(validated), input.actorId, now, input.tenantId);

      this.db
        .prepare(
          "INSERT INTO outbox_events (event_id, tenant_id, event_type, version, actor_id, trace_id, payload_json, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          `evt_${randomBytes(8).toString("hex")}`,
          input.tenantId,
          input.eventType,
          nextRev,
          input.actorId,
          input.traceId,
          JSON.stringify({ revision: nextRev, productCount: validated.products.length }),
          now,
        );
      const reconciled = applySqliteOperation(this.db,registryOperation({...input,action:{kind:"committedSave",now,previous:fromJson<StudioState>(cur.state_json)}}));
      validated = reconciled.state as StudioState;
      this.db.exec("COMMIT");
      return {
        tenantId: input.tenantId,
        revision: nextRev,
        state: validated,
        updatedBy: input.actorId,
        updatedAt: now,
      };
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  async getIdempotencyRecord(tenantId: string, idemKey: string) {
    const row = this.db
      .prepare(
        "SELECT method, path, status_code, response_json,actor_id,request_digest,source_site_id FROM idempotency_keys WHERE tenant_id = ? AND idem_key = ?",
      )
      .get(tenantId, idemKey) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      actorId: row.actor_id ? String(row.actor_id) : undefined,
      digest: row.request_digest ? String(row.request_digest) : undefined,
      sourceSiteId: row.source_site_id ? String(row.source_site_id) : undefined,
      method: String(row.method),
      path: String(row.path),
      statusCode: Number(row.status_code),
      response: JSON.parse(String(row.response_json)),
    };
  }

  async saveIdempotencyRecord(input: {
    tenantId: string;
    idemKey: string;
    method: string;
    path: string;
    statusCode: number;
    response: unknown;
    actorId?: string;
    digest?: string;
  }) {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO idempotency_keys
         (tenant_id, idem_key, method, path, status_code, response_json, created_at, actor_id, request_digest)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.tenantId,
        input.idemKey,
        input.method,
        input.path,
        input.statusCode,
        JSON.stringify(input.response),
        new Date().toISOString(),input.actorId ?? null,input.digest ?? null,
      );
  }

  async appendAudit(entry: Omit<AuditEntry, "id" | "createdAt">): Promise<AuditEntry> {
    return this.writeAudit(entry);
  }

  private writeAudit(entry: Omit<AuditEntry, "id" | "createdAt">): AuditEntry {
    const id = `aud_${randomBytes(8).toString("hex")}`;
    const createdAt = new Date().toISOString();
    const safeMeta = redactMetadata(entry.metadata);
    this.db
      .prepare(
        `INSERT INTO audit_logs
         (id, tenant_id, actor_id, actor_email, actor_role, action, resource_type, resource_id, reason, trace_id, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        entry.tenantId,
        entry.actorId,
        entry.actorEmail,
        entry.actorRole,
        entry.action,
        entry.resourceType,
        entry.resourceId,
        entry.reason ?? null,
        entry.traceId,
        JSON.stringify(safeMeta),
        createdAt,
      );
    return { ...entry, id, metadata: safeMeta, createdAt };
  }

  async listAuditLogs(tenantId: string, limit = 30): Promise<AuditEntry[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM audit_logs WHERE tenant_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?",
      )
      .all(tenantId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      tenantId: String(r.tenant_id),
      actorId: String(r.actor_id),
      actorEmail: String(r.actor_email),
      actorRole: String(r.actor_role) as Role,
      action: String(r.action),
      resourceType: String(r.resource_type),
      resourceId: String(r.resource_id),
      ...(r.reason ? { reason: String(r.reason) } : {}),
      traceId: String(r.trace_id),
      metadata: JSON.parse(String(r.metadata_json)),
      createdAt: String(r.created_at),
    }));
  }

  async getTodayAiSpendMicros(tenantId: string): Promise<number> {
    const dayPrefix = new Date().toISOString().slice(0, 10);
    const row = this.db
      .prepare(
        "SELECT COALESCE(SUM(estimated_usd_micros), 0) AS total FROM ai_attempts WHERE tenant_id = ? AND created_at >= ?",
      )
      .get(tenantId, `${dayPrefix}T00:00:00.000Z`) as Record<string, unknown>;
    return Number(row?.total ?? 0);
  }

  async recordAiAttempt(input: {
    tenantId: string;
    provider: string;
    model: string;
    status: "succeeded" | "failed";
    errorCode?: string;
    reason?: string;
    inputTokens: number;
    outputTokens: number;
    estimatedUsdMicros: number;
    pricing?: ModelPrice;
  }): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO ai_attempts
         (id, tenant_id, provider, model, status, error_code, reason, input_tokens, output_tokens, estimated_usd_micros, pricing_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        `att_${randomBytes(8).toString("hex")}`,
        input.tenantId,
        input.provider,
        input.model,
        input.status,
        input.errorCode ?? null,
        input.reason ?? null,
        input.inputTokens,
        input.outputTokens,
        input.estimatedUsdMicros,
        input.pricing ? JSON.stringify(input.pricing) : null,
        new Date().toISOString(),
      );
  }

  private mapSuggestion(r: Record<string, unknown>): Suggestion {
    const kind = String(r.target_kind);
    const target: SuggestionTarget =
      kind === "product"
        ? {
            kind: "product",
            productId: String(r.target_product_id),
            field: String(r.target_field) as "description" | "seoTitle",
          }
        : {
            kind: "site",
            ...(r.target_site_id ? {siteId:String(r.target_site_id)} : {}),
            field: String(r.target_field) as
              | "kicker"
              | "headline"
              | "description"
              | "cta",
          };
    return {
      id: String(r.id),
      tenantId: String(r.tenant_id),
      target,
      ...(r.target_site_id ? {siteId:String(r.target_site_id)} : {}),
      content: String(r.content),
      ...(r.rationale ? { rationale: String(r.rationale) } : {}),
      generatedBy: String(r.generated_by),
      source: "llm_suggestion",
      promptVersion: String(r.prompt_version),
      reviewStatus: String(r.review_status) as Suggestion["reviewStatus"],
      ...(r.previous_value !== null && r.previous_value !== undefined
        ? { previousValue: String(r.previous_value) }
        : {}),
      ...(r.previous_status
        ? { previousStatus: String(r.previous_status) as ProductStatus }
        : {}),
      cost: {
        inputTokens: Number(r.input_tokens),
        outputTokens: Number(r.output_tokens),
        estimatedUsdMicros: Number(r.estimated_usd_micros),
      },
      createdBy: String(r.created_by),
      ...(r.decided_by ? { decidedBy: String(r.decided_by) } : {}),
      createdAt: String(r.created_at),
      ...(r.decided_at ? { decidedAt: String(r.decided_at) } : {}),
    };
  }

  async createSuggestion(
    input: Omit<Suggestion, "id" | "createdAt">,
    audit?: Omit<AuditEntry, "id" | "createdAt" | "resourceId">,
  ): Promise<Suggestion> {
    const id = `sug_${randomBytes(8).toString("hex")}`;
    const createdAt = new Date().toISOString();
    if (audit) this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          `INSERT INTO suggestions
           (id, tenant_id, target_kind, target_product_id, target_field, content, rationale,
            generated_by, source, prompt_version, review_status, previous_value, previous_status,
            input_tokens, output_tokens, estimated_usd_micros, created_by, decided_by, created_at, decided_at, target_site_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'llm_suggestion', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.tenantId,
          input.target.kind,
          input.target.kind === "product" ? input.target.productId : null,
          input.target.field,
          input.content,
          input.rationale ?? null,
          input.generatedBy,
          input.promptVersion,
          input.reviewStatus,
          input.previousValue ?? null,
          input.previousStatus ?? null,
          input.cost.inputTokens,
          input.cost.outputTokens,
          input.cost.estimatedUsdMicros,
          input.createdBy,
          input.decidedBy ?? null,
          createdAt,
          input.decidedAt ?? null,
          input.target.kind === "site" ? input.target.siteId ?? "site-default" : null,
        );
      if (audit) this.writeAudit({ ...audit, resourceId: id });
      const row = this.db.prepare("SELECT * FROM suggestions WHERE tenant_id = ? AND id = ?").get(input.tenantId, id);
      const suggestion = this.mapSuggestion(row as Record<string, unknown>);
      if (audit) this.db.exec("COMMIT");
      return suggestion;
    } catch (error) {
      if (audit) this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async listSuggestions(tenantId: string, limit = 30): Promise<Suggestion[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM suggestions WHERE tenant_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?",
      )
      .all(tenantId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapSuggestion(r));
  }

  async getSuggestion(
    tenantId: string,
    suggestionId: string,
  ): Promise<Suggestion | null> {
    const row = this.db
      .prepare("SELECT * FROM suggestions WHERE tenant_id = ? AND id = ?")
      .get(tenantId, suggestionId) as Record<string, unknown> | undefined;
    return row ? this.mapSuggestion(row) : null;
  }

  async updateSuggestionStatus(input: {
    tenantId: string;
    suggestionId: string;
    reviewStatus: Suggestion["reviewStatus"];
    previousValue?: string;
    previousStatus?: ProductStatus;
    decidedBy: string;
  }): Promise<Suggestion> {
    const now = new Date().toISOString();
    if (input.previousValue !== undefined) {
      this.db
        .prepare(
          "UPDATE suggestions SET review_status = ?, previous_value = ?, previous_status = ?, decided_by = ?, decided_at = ? WHERE tenant_id = ? AND id = ?",
        )
        .run(
          input.reviewStatus,
          input.previousValue,
          input.previousStatus ?? null,
          input.decidedBy,
          now,
          input.tenantId,
          input.suggestionId,
        );
    } else {
      this.db
        .prepare(
          "UPDATE suggestions SET review_status = ?, decided_by = ?, decided_at = ? WHERE tenant_id = ? AND id = ?",
        )
        .run(
          input.reviewStatus,
          input.decidedBy,
          now,
          input.tenantId,
          input.suggestionId,
        );
    }
    const updated = await this.getSuggestion(input.tenantId, input.suggestionId);
    if (!updated) throw new Error("建议记录不存在");
    return updated;
  }

  // ===== P1-A Shopify SQLite Methods =====
  async saveShopifyConnection(input: {
    tenantId: string;
    shopDomain: string;
    encryptedToken?: string;
    maskedToken: string;
    encryptedWebhookSecret?: string;
    sandboxMode: boolean;
  }): Promise<ShopifyConnectionView> {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO shopify_connections
         (tenant_id, shop_domain, encrypted_token, masked_token, encrypted_webhook_secret, sandbox_mode, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'connected', ?)
         ON CONFLICT(tenant_id) DO UPDATE SET
           shop_domain = excluded.shop_domain,
           encrypted_token = COALESCE(excluded.encrypted_token, shopify_connections.encrypted_token),
           masked_token = excluded.masked_token,
           encrypted_webhook_secret = COALESCE(excluded.encrypted_webhook_secret, shopify_connections.encrypted_webhook_secret),
           sandbox_mode = excluded.sandbox_mode,
           status = 'connected',
           updated_at = excluded.updated_at`,
      )
      .run(
        input.tenantId,
        input.shopDomain,
        input.encryptedToken ?? null,
        input.maskedToken,
        input.encryptedWebhookSecret ?? null,
        input.sandboxMode ? 1 : 0,
        now,
      );
    const saved = await this.getShopifyConnection(input.tenantId);
    const { encryptedToken: _et, encryptedWebhookSecret: _ew, ...view } = saved!;
    return view;
  }

  async getShopifyConnection(tenantId: string): Promise<StoredShopifyConnection | null> {
    const r = this.db
      .prepare("SELECT * FROM shopify_connections WHERE tenant_id = ?")
      .get(tenantId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      tenantId: String(r.tenant_id),
      shopDomain: String(r.shop_domain),
      maskedToken: String(r.masked_token),
      hasWebhookSecret: Boolean(r.encrypted_webhook_secret),
      sandboxMode: Boolean(r.sandbox_mode),
      status: String(r.status) as ShopifyConnectionView["status"],
      ...(r.last_synced_at ? { lastSyncedAt: String(r.last_synced_at) } : {}),
      updatedAt: String(r.updated_at),
      ...(r.encrypted_token ? { encryptedToken: String(r.encrypted_token) } : {}),
      ...(r.encrypted_webhook_secret
        ? { encryptedWebhookSecret: String(r.encrypted_webhook_secret) }
        : {}),
    };
  }

  async touchShopifyLastSynced(tenantId: string, iso: string): Promise<void> {
    this.db
      .prepare(
        "UPDATE shopify_connections SET last_synced_at = ?, updated_at = ? WHERE tenant_id = ?",
      )
      .run(iso, iso, tenantId);
  }

  async listShopifyMappings(tenantId: string): Promise<ShopifyProductMapping[]> {
    const rows = this.db
      .prepare("SELECT * FROM shopify_mappings WHERE tenant_id = ? ORDER BY sku ASC")
      .all(tenantId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      tenantId: String(r.tenant_id),
      localProductId: String(r.local_product_id),
      sku: String(r.sku),
      shopifyProductId: String(r.shopify_product_id),
      shopifyVariantId: String(r.shopify_variant_id),
      shopifyInventoryItemId: String(r.shopify_inventory_item_id),
      lastSyncedAt: String(r.last_synced_at),
      remoteUpdatedAt: String(r.remote_updated_at),
      syncStatus: String(r.sync_status) as ShopifyProductMapping["syncStatus"],
      ...(r.conflict_json ? { conflict: JSON.parse(String(r.conflict_json)) } : {}),
    }));
  }

  async upsertShopifyMappings(
    tenantId: string,
    mappings: Array<Omit<ShopifyProductMapping, "id">>,
  ): Promise<ShopifyProductMapping[]> {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const stmt = this.db.prepare(
        `INSERT INTO shopify_mappings
         (id, tenant_id, local_product_id, sku, shopify_product_id, shopify_variant_id, shopify_inventory_item_id, last_synced_at, remote_updated_at, sync_status, conflict_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id, local_product_id) DO UPDATE SET
           sku = excluded.sku,
           shopify_product_id = excluded.shopify_product_id,
           shopify_variant_id = excluded.shopify_variant_id,
           shopify_inventory_item_id = excluded.shopify_inventory_item_id,
           last_synced_at = excluded.last_synced_at,
           remote_updated_at = excluded.remote_updated_at,
           sync_status = excluded.sync_status,
           conflict_json = excluded.conflict_json`,
      );
      for (const m of mappings) {
        stmt.run(
          `map_${randomBytes(8).toString("hex")}`,
          tenantId,
          m.localProductId,
          m.sku,
          m.shopifyProductId,
          m.shopifyVariantId,
          m.shopifyInventoryItemId,
          m.lastSyncedAt,
          m.remoteUpdatedAt,
          m.syncStatus,
          m.conflict ? JSON.stringify(m.conflict) : null,
        );
      }
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    return this.listShopifyMappings(tenantId);
  }

  private mapWebhookJob(r: Record<string, unknown>): ShopifyWebhookJob {
    return {
      id: String(r.id),
      tenantId: String(r.tenant_id),
      webhookId: String(r.webhook_id),
      topic: String(r.topic),
      status: String(r.status) as ShopifyWebhookJob["status"],
      attempts: Number(r.attempts),
      ...(r.last_error ? { lastError: String(r.last_error) } : {}),
      ...(r.next_retry_at ? { nextRetryAt: String(r.next_retry_at) } : {}),
      payloadSummary: String(r.payload_summary),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  async recordShopifyWebhookJob(input: {
    tenantId: string;
    webhookId: string;
    topic: string;
    status: ShopifyWebhookJob["status"];
    attempts: number;
    lastError?: string;
    nextRetryAt?: string;
    payloadSummary: string;
    payload: unknown;
  }): Promise<{ job: ShopifyWebhookJob; duplicate: boolean }> {
    const existing = this.db
      .prepare(
        "SELECT * FROM shopify_webhook_jobs WHERE tenant_id = ? AND webhook_id = ?",
      )
      .get(input.tenantId, input.webhookId) as Record<string, unknown> | undefined;
    if (existing) {
      return { job: this.mapWebhookJob(existing), duplicate: true };
    }
    const id = `whj_${randomBytes(8).toString("hex")}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO shopify_webhook_jobs
         (id, tenant_id, webhook_id, topic, status, attempts, last_error, next_retry_at, payload_summary, payload_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.tenantId,
        input.webhookId,
        input.topic,
        input.status,
        input.attempts,
        input.lastError ?? null,
        input.nextRetryAt ?? null,
        input.payloadSummary,
        JSON.stringify(input.payload),
        now,
        now,
      );
    const created = this.db
      .prepare("SELECT * FROM shopify_webhook_jobs WHERE id = ?")
      .get(id) as Record<string, unknown>;
    return { job: this.mapWebhookJob(created), duplicate: false };
  }

  async updateShopifyWebhookJob(input: {
    tenantId: string;
    jobId: string;
    status: ShopifyWebhookJob["status"];
    attempts: number;
    lastError?: string;
    nextRetryAt?: string;
  }): Promise<ShopifyWebhookJob | null> {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE shopify_webhook_jobs
         SET status = ?, attempts = ?, last_error = ?, next_retry_at = ?, updated_at = ?
         WHERE tenant_id = ? AND id = ?`,
      )
      .run(
        input.status,
        input.attempts,
        input.lastError ?? null,
        input.nextRetryAt ?? null,
        now,
        input.tenantId,
        input.jobId,
      );
    const row = this.db
      .prepare(
        "SELECT * FROM shopify_webhook_jobs WHERE tenant_id = ? AND id = ?",
      )
      .get(input.tenantId, input.jobId) as Record<string, unknown> | undefined;
    return row ? this.mapWebhookJob(row) : null;
  }

  async listShopifyWebhookJobs(
    tenantId: string,
    limit = 20,
    visible?: Set<string>,
  ): Promise<ShopifyWebhookJob[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM shopify_webhook_jobs WHERE tenant_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?",
      )
      .all(tenantId, limit) as Array<Record<string, unknown>>;
    return rows.filter(r => !visible || permitsSiteReferences(JSON.parse(String(r.payload_json)),visible)).map(r => this.mapWebhookJob(r));
  }

  async getShopifyWebhookJobPayload(tenantId: string, jobId: string) {
    const row = this.db
      .prepare(
        "SELECT * FROM shopify_webhook_jobs WHERE tenant_id = ? AND id = ?",
      )
      .get(tenantId, jobId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      job: this.mapWebhookJob(row),
      payload: JSON.parse(String(row.payload_json)),
    };
  }

  // ===== P1-B Scheduler SQLite Methods =====
  async getSchedulerConfig(tenantId: string): Promise<SchedulerConfig> {
    const row = this.db
      .prepare("SELECT * FROM scheduler_configs WHERE tenant_id = ?")
      .get(tenantId) as Record<string, unknown> | undefined;
    if (!row) {
      return {
        enabled: false,
        intervalMinutes: 60,
        lowStockThreshold: 10,
        timezone: "UTC",
      };
    }
    return {
      enabled: Boolean(row.enabled),
      intervalMinutes: Number(row.interval_minutes),
      lowStockThreshold: Number(row.low_stock_threshold),
      timezone: String(row.timezone),
      ...(row.notify_webhook_url
        ? { notifyWebhookUrl: String(row.notify_webhook_url) }
        : {}),
      ...(row.last_run_at ? { lastRunAt: String(row.last_run_at) } : {}),
      ...(row.last_run_summary
        ? { lastRunSummary: String(row.last_run_summary) }
        : {}),
    };
  }

  async saveSchedulerConfig(
    tenantId: string,
    config: SchedulerConfig,
  ): Promise<SchedulerConfig> {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO scheduler_configs
         (tenant_id, enabled, interval_minutes, low_stock_threshold, timezone, notify_webhook_url, last_run_at, last_run_summary, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id) DO UPDATE SET
           enabled = excluded.enabled,
           interval_minutes = excluded.interval_minutes,
           low_stock_threshold = excluded.low_stock_threshold,
           timezone = excluded.timezone,
           notify_webhook_url = excluded.notify_webhook_url,
           last_run_at = COALESCE(excluded.last_run_at, scheduler_configs.last_run_at),
           last_run_summary = COALESCE(excluded.last_run_summary, scheduler_configs.last_run_summary),
           updated_at = excluded.updated_at`,
      )
      .run(
        tenantId,
        config.enabled ? 1 : 0,
        config.intervalMinutes,
        config.lowStockThreshold,
        config.timezone,
        config.notifyWebhookUrl ?? null,
        config.lastRunAt ?? null,
        config.lastRunSummary ?? null,
        now,
      );
    return this.getSchedulerConfig(tenantId);
  }

  async listEnabledScheduledTenants(): Promise<string[]> {
    const rows = this.db
      .prepare("SELECT tenant_id FROM scheduler_configs WHERE enabled = 1")
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => String(r.tenant_id));
  }
}

// ===== 2. PostgreSQL Repository =====

export class PostgresRepository implements Repository {
  readonly driver = "postgres" as const;
  private readonly pool: pg.Pool;
  async getSiteGenerationDraft(tenantId: string, siteId: string, userId: string) {
    return generationDraft((await this.pool.query(pgSql(generationTargetSql),[tenantId,siteId,userId])).rows[0]);
  }
  async listSiteRoles(tenantId: string,userId: string) {
    return visibleRoles((await this.pool.query(pgSql(visibleRolesSql),[tenantId,userId])).rows);
  }
  async listListingSourceTenants() {
    await this.pool.query("DELETE FROM custom_ai_audit WHERE expires_at<=$1",[new Date().toISOString()]);
    const rows = (await this.pool.query("SELECT tenant_id FROM site_listing_sources ORDER BY tenant_id")).rows;
    return rows.map(row => String(row.tenant_id));
  }

  async reconcileStoredListing(tenantId: string) {
    const operation = registryOperation({tenantId, actorId:"system:scheduler", traceId:randomBytes(16).toString("hex"), action:{kind:"scheduled"}});
    await this.runSiteOperation({tenantId}, operation, false, undefined, true);
  }

  async siteRegistry(input: RegistryInput) {
    if (["list","detail","manifest"].includes(input.action.kind)) await this.runSiteOperation(input,registryOperation({...input,action:{kind:"initialize"}}));
    return this.runSiteOperation(input,registryOperation(input),input.action.kind === "manifest",input.action.kind === "listingSource" ? input.actorId : undefined); }

  async inspectCustomBatchRetirement(scope: BatchScope) {
    return this.runSiteOperation(scope, inspectBatchRetirement(scope), true);
  }

  private readonly testSettlements = new CustomSettlements();

  async customAi(input: CustomInput, keys?: CredentialKeys) {
    if (input.action.kind === "alertsSummary") return this.runSiteOperation(input, customOperation(input), true);
    if (input.action.kind === "ackAlert") return this.runSiteOperation(input, customOperation(input), false, input.userId);
    return this.testSettlements.run(input, keys, op => this.runSiteOperation(input, op, false, input.userId));
  }

  async recordRetirementProgress(progress: RetirementProgress) {
    await this.runSiteOperation(progress, saveRetirementProgress(progress));
  }

  async nextHostedJob(now: string) {
    return (await this.pool.query<DueJob>(pgSql(dueJobSql), [now, now])).rows[0];
  }
  async mediaTransaction<T extends Row>(site:{tenantId:string}, operation:Generator<Statement,T,Row[]>) {
    return this.runSiteOperation(site,operation);
  }
  async commitEnvironmentSwitch(input: EnvironmentSwitch) {
    return this.runSiteOperation(input, commitEnvironmentSwitch(input));
  }

  async hosting(input: HostingInput) {
    return this.runSiteOperation(input, hostingOperation(input,visibleRolesSql,visibleRoles), input.method === "GET", undefined, (input.action==="releases" || input.action==="rollback") && input.method==="POST");
  }

  async siteGrant(input: GrantInput) { return this.runSiteOperation(input,grantOperation(input)); }

  private async runSiteOperation<T extends Row>(input: {tenantId:string}, operation: Generator<Statement,T,Row[]>, snapshotRead = false, sourceActor?: string, lockWorkspace = false) {
    const client = await this.pool.connect();
    try {
      await client.query(snapshotRead ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
      if (!snapshotRead) await client.query("SELECT id FROM tenants WHERE id=$1 FOR UPDATE",[input.tenantId]);
      if (sourceActor) {
        await client.query("SELECT role FROM memberships WHERE tenant_id=$1 AND user_id=$2 FOR UPDATE",[input.tenantId,sourceActor]);
      }
      if (sourceActor || lockWorkspace) {
        await client.query("SELECT revision FROM tenant_workspaces WHERE tenant_id=$1 FOR UPDATE",[input.tenantId]);
      }
      const result = await applyPostgresOperation(client,operation);
      await client.query("COMMIT");
      return result;
    } catch(error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }

  private constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  static async connect(
    connectionString: string,
    schemaSqlPath?: string,
  ): Promise<PostgresRepository> {
    const pool = new pg.Pool({ connectionString });
    if (schemaSqlPath) {
      const ddl = readFileSync(schemaSqlPath, "utf-8");
      await pool.query(ddl);
    }
    return new PostgresRepository(pool);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private mapTenant(row: Record<string, unknown>): TenantRecord {
    return {
      id: String(row.id),
      name: String(row.name),
      slug: String(row.slug),
      status: String(row.status),
      dailyBudgetUsdMicros: Number(row.daily_budget_usd_micros),
      aiCircuitOpen: Boolean(row.ai_circuit_open),
      createdAt: new Date(String(row.created_at)).toISOString(),
    };
  }

  async registerUserWithTenant(input: {
    email: string;
    password: string;
    displayName: string;
    tenantName: string;
  }) {
    const email = input.email.trim().toLowerCase();
    const userId = `usr_${randomBytes(8).toString("hex")}`;
    const tenantId = `ten_${randomBytes(8).toString("hex")}`;
    const slug = `studio-${randomBytes(4).toString("hex")}`;
    const seed = createDefaultStudioSeed();
    seed.site.brand = input.tenantName.trim().slice(0, 40) || seed.site.brand;
    const now = new Date().toISOString();

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES ($1, $2, $3, $4, $5)",
        [userId, email, input.displayName.trim(), hashPassword(input.password), now],
      );
      await client.query(
        "INSERT INTO tenants (id, name, slug, status, daily_budget_usd_micros, ai_circuit_open, created_at, updated_at) VALUES ($1, $2, $3, 'active', 2000000, FALSE, $4, $4)",
        [tenantId, input.tenantName.trim(), slug, now],
      );
      await client.query(
        "INSERT INTO memberships (id, tenant_id, user_id, role, status, created_at) VALUES ($1, $2, $3, 'owner', 'active', $4)",
        [`mbr_${randomBytes(8).toString("hex")}`, tenantId, userId, now],
      );
      await client.query(
        "INSERT INTO tenant_workspaces (tenant_id, revision, state_json, updated_by, updated_at) VALUES ($1, 1, $2::jsonb, $3, $4)",
        [tenantId, JSON.stringify(seed), userId, now],
      );
      await client.query(
        `INSERT INTO sites (tenant_id, id, slug, name, draft_json, releases_json, created_at, updated_at)
         VALUES ($1, 'site-default', 'default-site', $2, $3::jsonb, $4::jsonb, $5, $5)`,
        [tenantId, seed.site.brand, JSON.stringify(seed.site), JSON.stringify(seed.releases), now],
      );
      for (const [sql, ...params] of hostedSiteSeeds(tenantId, "site-default", now)) {
        await client.query(pgSql(sql), params);
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
    return {
      user: { id: userId, email, displayName: input.displayName.trim(), createdAt: now },
      tenant: {
        id: tenantId,
        name: input.tenantName.trim(),
        slug,
        status: "active",
        dailyBudgetUsdMicros: 2_000_000,
        aiCircuitOpen: false,
        createdAt: now,
      },
      role: "owner" as const,
    };
  }

  async authenticateUser(email: string, password: string) {
    const cleanEmail = email.trim().toLowerCase();
    const res = await this.pool.query("SELECT * FROM users WHERE email = $1", [cleanEmail]);
    const userRow = res.rows[0];
    if (!userRow || !verifyPassword(password, String(userRow.password_hash))) return null;
    const mbrRes = await this.pool.query(
      `SELECT m.role, t.* FROM memberships m
       JOIN tenants t ON t.id = m.tenant_id
       WHERE m.user_id = $1 AND m.status = 'active'`,
      [userRow.id],
    );
    return {
      user: {
        id: String(userRow.id),
        email: String(userRow.email),
        displayName: String(userRow.display_name),
        createdAt: new Date(String(userRow.created_at)).toISOString(),
      },
      memberships: mbrRes.rows.map((r) => ({
        tenant: this.mapTenant(r),
        role: String(r.role) as Role,
      })),
    };
  }

  async ensureDemoAccount() {
    const demoEmail = "demo@atelier-noma.local";
    const existing = await this.pool.query("SELECT * FROM users WHERE email = $1", [demoEmail]);
    if (!existing.rows[0]) {
      return this.registerUserWithTenant({
        email: demoEmail,
        password: "demo-local-password-2026",
        displayName: "Miko (Demo Owner)",
        tenantName: "Atelier Noma",
      });
    }
    const u = existing.rows[0];
    const mbr = await this.pool.query(
      "SELECT m.role, t.* FROM memberships m JOIN tenants t ON t.id = m.tenant_id WHERE m.user_id = $1 LIMIT 1",
      [u.id],
    );
    return {
      user: {
        id: String(u.id),
        email: String(u.email),
        displayName: String(u.display_name),
        createdAt: new Date(String(u.created_at)).toISOString(),
      },
      tenant: this.mapTenant(mbr.rows[0]),
      role: String(mbr.rows[0].role) as Role,
    };
  }

  async createSession(userId: string, tenantId: string, ttlMs = 7 * 86_400_000): Promise<string> {
    const rawToken = `bhs_${randomBytes(24).toString("hex")}`;
    const now = new Date();
    const exp = new Date(now.getTime() + ttlMs);
    await this.pool.query(
      "INSERT INTO sessions (token_hash, user_id, tenant_id, expires_at, created_at) VALUES ($1, $2, $3, $4, $5)",
      [hashSessionToken(rawToken), userId, tenantId, exp.toISOString(), now.toISOString()],
    );
    return rawToken;
  }

  async resolveSession(rawToken: string): Promise<SessionContext | null> {
    const res = await this.pool.query(
      `SELECT s.expires_at, u.id AS u_id, u.email AS u_email, u.display_name AS u_name, u.created_at AS u_created,
              m.role AS m_role, m.status AS m_status, t.*
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN tenants t ON t.id = s.tenant_id
       JOIN memberships m ON m.tenant_id = s.tenant_id AND m.user_id = s.user_id
       WHERE s.token_hash = $1`,
      [hashSessionToken(rawToken)],
    );
    const row = res.rows[0];
    if (!row || row.m_status !== "active" || new Date(row.expires_at).getTime() <= Date.now()) {
      return null;
    }
    return {
      user: {
        id: String(row.u_id),
        email: String(row.u_email),
        displayName: String(row.u_name),
        createdAt: new Date(String(row.u_created)).toISOString(),
      },
      tenant: this.mapTenant(row),
      role: String(row.m_role) as Role,
    };
  }

  async deleteSession(rawToken: string): Promise<void> {
    await this.pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashSessionToken(rawToken)]);
  }

  async getMembership(tenantId: string, userId: string): Promise<MembershipRecord | null> {
    const res = await this.pool.query(
      "SELECT * FROM memberships WHERE tenant_id = $1 AND user_id = $2 AND status = 'active'",
      [tenantId, userId],
    );
    const r = res.rows[0];
    return r
      ? {
          id: String(r.id),
          tenantId: String(r.tenant_id),
          userId: String(r.user_id),
          role: String(r.role) as Role,
          status: String(r.status),
        }
      : null;
  }

  async upsertMemberRole(input: {
    tenantId: string;
    email: string;
    displayName?: string;
    password?: string;
    role: Role;
  }) {
    const email = input.email.trim().toLowerCase();
    const now = new Date().toISOString();
    const uRes = await this.pool.query("SELECT * FROM users WHERE email = $1", [email]);
    let userId: string;
    let displayName: string;
    if (!uRes.rows[0]) {
      userId = `usr_${randomBytes(8).toString("hex")}`;
      displayName = input.displayName?.trim() || email.split("@")[0];
      await this.pool.query(
        "INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES ($1, $2, $3, $4, $5)",
        [userId, email, displayName, hashPassword(newMemberPassword(input.password)), now],
      );
    } else {
      userId = String(uRes.rows[0].id);
      displayName = String(uRes.rows[0].display_name);
    }
    await this.pool.query(
      `INSERT INTO memberships (id, tenant_id, user_id, role, status, created_at)
       VALUES ($1, $2, $3, $4, 'active', $5)
       ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'active'`,
      [`mbr_${randomBytes(8).toString("hex")}`, input.tenantId, userId, input.role, now],
    );
    return { userId, email, displayName, role: input.role };
  }

  async removeMembership(tenantId: string, userId: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM memberships WHERE tenant_id = $1 AND user_id = $2", [tenantId, userId]);
      // Expire rather than delete sessions, preserving records for retention.
      await client.query("UPDATE sessions SET expires_at = $1 WHERE tenant_id = $2 AND user_id = $3 AND expires_at > $1",
        [new Date().toISOString(), tenantId, userId]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async getTenantAiSettings(tenantId: string): Promise<StoredTenantAiSettings | null> {
    const result = await this.pool.query("SELECT provider, region, encrypted_credential FROM tenant_ai_settings WHERE tenant_id = $1", [tenantId]);
    const row = result.rows[0];
    return row ? { provider: String(row.provider), region: String(row.region), encryptedCredential: String(row.encrypted_credential) } : null;
  }

  async saveTenantAiSettings(tenantId: string, settings: StoredTenantAiSettings, defaultModel?: string | null): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT id FROM tenants WHERE id = $1 FOR UPDATE", [tenantId]);
      await client.query("INSERT INTO tenant_ai_settings (tenant_id, provider, region, encrypted_credential) VALUES ($1, $2, $3, $4) ON CONFLICT (tenant_id) DO UPDATE SET provider = excluded.provider, region = excluded.region, encrypted_credential = excluded.encrypted_credential",
        [tenantId, settings.provider, settings.region, settings.encryptedCredential]);
      if (defaultModel !== undefined) await client.query("UPDATE tenants SET default_model = $1 WHERE id = $2", [defaultModel, tenantId]);
      await client.query("COMMIT");
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }

  async getTenantDefaultModel(tenantId: string): Promise<string | undefined> {
    const result = await this.pool.query("SELECT default_model FROM tenants WHERE id = $1", [tenantId]);
    const value = result.rows[0]?.default_model;
    return value == null ? undefined : String(value);
  }

  async getAiModelPreference(scope: AiModelPreferenceScope): Promise<AiModelPreference | null> {
    const result = await this.pool.query("SELECT model_id, display_name FROM ai_model_preferences WHERE tenant_id = $1 AND user_id = $2 AND provider = $3 AND region = $4",
      [scope.tenantId, scope.userId, scope.provider, scope.region]);
    const row = result.rows[0];
    return row ? { ...scope, modelId: String(row.model_id), displayName: String(row.display_name) } : null;
  }

  async setTenantDefaultModel(tenantId: string, model: string | undefined, expectedRoute?: Pick<StoredTenantAiSettings, "provider" | "region"> | null): Promise<boolean> {
    if (model !== undefined && (typeof model !== "string" || !model.trim())) throw new Error("Invalid default model");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Serialize with provider/default updates before checking the current route.
      await client.query("SELECT id FROM tenants WHERE id = $1 FOR UPDATE", [tenantId]);
      const result = expectedRoute === undefined
        ? await client.query("UPDATE tenants SET default_model = $1 WHERE id = $2", [model ?? null, tenantId])
        : await client.query(`UPDATE tenants SET default_model = $1 WHERE id = $2 AND (
          ($3::text IS NULL AND NOT EXISTS (SELECT 1 FROM tenant_ai_settings WHERE tenant_id = tenants.id)) OR
          EXISTS (SELECT 1 FROM tenant_ai_settings WHERE tenant_id = tenants.id AND provider = $3 AND region = $4))`,
        [model ?? null, tenantId, expectedRoute?.provider ?? null, expectedRoute?.region ?? null]);
      await client.query("COMMIT");
      return (result.rowCount ?? 0) > 0;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }

  async acceptAiModelPreference(input: AiModelAcceptance): Promise<void> {
    validateModelAcceptance(input);
    await orderAiModelPreference(this, input, write => this.commitAiModelPreference(input, write));
  }

  private async commitAiModelPreference(input: AiModelAcceptance, writePreference: boolean): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Lock membership and tenant even for a reset of an absent preference.
      const result = await client.query("SELECT t.* FROM tenants t JOIN memberships m ON m.tenant_id = t.id WHERE t.id = $1 AND m.user_id = $2 AND m.status = 'active' AND t.status = 'active' FOR UPDATE OF t, m",
        [input.tenantId, input.userId]);
      const tenant = result.rows[0];
      if (!tenant) throw new AiModelAcceptanceError("MEMBERSHIP_REQUIRED");
      if (tenant.ai_circuit_open) throw new AiModelAcceptanceError("AI_CIRCUIT_OPEN");
      const spend = await client.query("SELECT COALESCE(SUM(estimated_usd_micros), 0) AS total FROM ai_attempts WHERE tenant_id = $1 AND created_at >= $2",
        [input.tenantId, new Date().toISOString().slice(0, 10) + "T00:00:00.000Z"]);
      if (Number(spend.rows[0].total) >= Number(tenant.daily_budget_usd_micros)) throw new AiModelAcceptanceError("BUDGET_EXCEEDED");
      if (writePreference && input.model !== undefined) {
        await client.query("INSERT INTO ai_model_preferences (tenant_id, user_id, provider, region, model_id, display_name) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (tenant_id, user_id, provider, region) DO UPDATE SET model_id = EXCLUDED.model_id, display_name = EXCLUDED.display_name",
          [input.tenantId, input.userId, input.provider, input.region, input.model.modelId, input.model.displayName]);
      } else if (writePreference) {
        await client.query("DELETE FROM ai_model_preferences WHERE tenant_id = $1 AND user_id = $2 AND provider = $3 AND region = $4",
          [input.tenantId, input.userId, input.provider, input.region]);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async getTenant(tenantId: string): Promise<TenantRecord | null> {
    const res = await this.pool.query("SELECT * FROM tenants WHERE id = $1", [tenantId]);
    return res.rows[0] ? this.mapTenant(res.rows[0]) : null;
  }

  async updateTenantBudget(
    tenantId: string,
    patch: { dailyBudgetUsdMicros?: number; aiCircuitOpen?: boolean },
  ): Promise<TenantRecord> {
    const cur = await this.getTenant(tenantId);
    if (!cur) throw new Error("租户不存在");
    await this.pool.query(
      "UPDATE tenants SET daily_budget_usd_micros = $1, ai_circuit_open = $2, updated_at = NOW() WHERE id = $3",
      [
        patch.dailyBudgetUsdMicros ?? cur.dailyBudgetUsdMicros,
        patch.aiCircuitOpen ?? cur.aiCircuitOpen,
        tenantId,
      ],
    );
    return (await this.getTenant(tenantId))!;
  }

  async getWorkspace(tenantId: string): Promise<WorkspaceSnapshot> {
    const res = await this.pool.query(
      "SELECT * FROM tenant_workspaces WHERE tenant_id = $1",
      [tenantId],
    );
    const row = res.rows[0];
    if (!row) throw new Error("租户工作区未初始化");
    return {
      tenantId,
      revision: Number(row.revision),
      state: stateSchema.parse(row.state_json),
      updatedBy: row.updated_by ? String(row.updated_by) : null,
      updatedAt: new Date(String(row.updated_at)).toISOString(),
    };
  }

  async saveWorkspace(input: {
    tenantId: string;
    expectedRevision?: number;
    legacyWrite?: boolean;
    state: StudioState;
    actorId: string;
    eventType: string;
    traceId: string;
  }): Promise<WorkspaceSnapshot> {
    let validated = stateSchema.parse(input.state);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT id FROM tenants WHERE id=$1 FOR UPDATE",[input.tenantId]);
      const cur = await client.query(
        "SELECT revision,state_json FROM tenant_workspaces WHERE tenant_id = $1 FOR UPDATE",
        [input.tenantId],
      );
      if (!cur.rows[0]) throw new Error("租户工作区不存在");
      if (input.legacyWrite) validated = authorizeLegacySave((await client.query(pgSql(visibleRolesSql),[input.tenantId,input.actorId])).rows,cur.rows[0].state_json,validated);
      const currentRev = Number(cur.rows[0].revision);
      if (input.expectedRevision !== undefined && input.expectedRevision !== currentRev) {
        throw new VersionConflictError(currentRev);
      }
      const nextRev = currentRev + 1;
      const now = new Date().toISOString();
      await client.query("UPDATE sites SET site_revision=$1,draft_json=$2,releases_json=$3,restore_backup_json=$4,updated_at=$5 WHERE tenant_id=$6 AND id='site-default'",
        [nextRev,JSON.stringify(validated.site),JSON.stringify(validated.releases),validated.restoreBackup ? JSON.stringify(validated.restoreBackup) : null,now,input.tenantId]);
      await client.query(
        "UPDATE tenant_workspaces SET revision = $1, state_json = $2::jsonb, updated_by = $3, updated_at = $4 WHERE tenant_id = $5",
        [nextRev, JSON.stringify(validated), input.actorId, now, input.tenantId],
      );
      await client.query(
        "INSERT INTO outbox_events (event_id, tenant_id, event_type, version, actor_id, trace_id, payload_json, occurred_at) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)",
        [
          `evt_${randomBytes(8).toString("hex")}`,
          input.tenantId,
          input.eventType,
          nextRev,
          input.actorId,
          input.traceId,
          JSON.stringify({ revision: nextRev }),
          now,
        ],
      );
      const reconciled = await applyPostgresOperation(client,registryOperation({...input,action:{kind:"committedSave",now,previous:fromJson<StudioState>(cur.rows[0].state_json)}}));
      validated = reconciled.state as StudioState;
      await client.query("COMMIT");
      return {
        tenantId: input.tenantId,
        revision: nextRev,
        state: validated,
        updatedBy: input.actorId,
        updatedAt: now,
      };
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }

  async getIdempotencyRecord(tenantId: string, idemKey: string) {
    const res = await this.pool.query(
      "SELECT method, path, status_code, response_json,actor_id,request_digest,source_site_id FROM idempotency_keys WHERE tenant_id = $1 AND idem_key = $2",
      [tenantId, idemKey],
    );
    return res.rows[0]
      ? { actorId:res.rows[0].actor_id, digest:res.rows[0].request_digest, sourceSiteId:res.rows[0].source_site_id, method: String(res.rows[0].method), path: String(res.rows[0].path), statusCode: Number(res.rows[0].status_code), response: res.rows[0].response_json }
      : null;
  }

  async saveIdempotencyRecord(input: {
    tenantId: string;
    idemKey: string;
    method: string;
    path: string;
    statusCode: number;
    response: unknown;
    actorId?: string;
    digest?: string;
  }) {
    await this.pool.query(
      `INSERT INTO idempotency_keys (tenant_id, idem_key, method, path, status_code, response_json,actor_id,request_digest)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb,$7,$8) ON CONFLICT DO NOTHING`,
      [input.tenantId, input.idemKey, input.method, input.path, input.statusCode, JSON.stringify(input.response),input.actorId ?? null,input.digest ?? null],
    );
  }

  async appendAudit(entry: Omit<AuditEntry, "id" | "createdAt">): Promise<AuditEntry> {
    return this.writeAudit(entry);
  }

  private async writeAudit(entry: Omit<AuditEntry, "id" | "createdAt">,
    connection: pg.Pool | pg.PoolClient = this.pool): Promise<AuditEntry> {
    const id = `aud_${randomBytes(8).toString("hex")}`;
    const createdAt = new Date().toISOString();
    const safeMeta = redactMetadata(entry.metadata);
    await connection.query(
      `INSERT INTO audit_logs (id, tenant_id, actor_id, actor_email, actor_role, action, resource_type, resource_id, reason, trace_id, metadata_json, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)`,
      [
        id,
        entry.tenantId,
        entry.actorId,
        entry.actorEmail,
        entry.actorRole,
        entry.action,
        entry.resourceType,
        entry.resourceId,
        entry.reason ?? null,
        entry.traceId,
        JSON.stringify(safeMeta),
        createdAt,
      ],
    );
    return { ...entry, id, metadata: safeMeta, createdAt };
  }

  async listAuditLogs(tenantId: string, limit = 30): Promise<AuditEntry[]> {
    const res = await this.pool.query(
      "SELECT * FROM audit_logs WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT $2",
      [tenantId, limit],
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      tenantId: String(r.tenant_id),
      actorId: String(r.actor_id),
      actorEmail: String(r.actor_email),
      actorRole: String(r.actor_role) as Role,
      action: String(r.action),
      resourceType: String(r.resource_type),
      resourceId: String(r.resource_id),
      ...(r.reason ? { reason: String(r.reason) } : {}),
      traceId: String(r.trace_id),
      metadata: (r.metadata_json as Record<string, unknown>) ?? {},
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async getTodayAiSpendMicros(tenantId: string): Promise<number> {
    const dayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
    const res = await this.pool.query(
      "SELECT COALESCE(SUM(estimated_usd_micros), 0) AS total FROM ai_attempts WHERE tenant_id = $1 AND created_at >= $2",
      [tenantId, dayStart],
    );
    return Number(res.rows[0]?.total ?? 0);
  }

  async recordAiAttempt(input: {
    tenantId: string;
    provider: string;
    model: string;
    status: "succeeded" | "failed";
    errorCode?: string;
    reason?: string;
    inputTokens: number;
    outputTokens: number;
    estimatedUsdMicros: number;
    pricing?: ModelPrice;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO ai_attempts (id, tenant_id, provider, model, status, error_code, reason, input_tokens, output_tokens, estimated_usd_micros, pricing_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
      [
        `att_${randomBytes(8).toString("hex")}`,
        input.tenantId,
        input.provider,
        input.model,
        input.status,
        input.errorCode ?? null,
        input.reason ?? null,
        input.inputTokens,
        input.outputTokens,
        input.estimatedUsdMicros,
        input.pricing ? JSON.stringify(input.pricing) : null,
      ],
    );
  }

  private mapPgSuggestion(r: Record<string, unknown>): Suggestion {
    const target: SuggestionTarget =
      String(r.target_kind) === "product"
        ? {
            kind: "product",
            productId: String(r.target_product_id),
            field: String(r.target_field) as "description" | "seoTitle",
          }
        : {
            kind: "site",
            ...(r.target_site_id ? {siteId:String(r.target_site_id)} : {}),
            field: String(r.target_field) as "kicker" | "headline" | "description" | "cta",
          };
    return {
      id: String(r.id),
      tenantId: String(r.tenant_id),
      target,
      ...(r.target_site_id ? {siteId:String(r.target_site_id)} : {}),
      content: String(r.content),
      ...(r.rationale ? { rationale: String(r.rationale) } : {}),
      generatedBy: String(r.generated_by),
      source: "llm_suggestion",
      promptVersion: String(r.prompt_version),
      reviewStatus: String(r.review_status) as Suggestion["reviewStatus"],
      ...(r.previous_value !== null && r.previous_value !== undefined
        ? { previousValue: String(r.previous_value) }
        : {}),
      ...(r.previous_status
        ? { previousStatus: String(r.previous_status) as ProductStatus }
        : {}),
      cost: {
        inputTokens: Number(r.input_tokens),
        outputTokens: Number(r.output_tokens),
        estimatedUsdMicros: Number(r.estimated_usd_micros),
      },
      createdBy: String(r.created_by),
      ...(r.decided_by ? { decidedBy: String(r.decided_by) } : {}),
      createdAt: new Date(String(r.created_at)).toISOString(),
      ...(r.decided_at ? { decidedAt: new Date(String(r.decided_at)).toISOString() } : {}),
    };
  }

  async createSuggestion(input: Omit<Suggestion, "id" | "createdAt">,
    audit?: Omit<AuditEntry, "id" | "createdAt" | "resourceId">): Promise<Suggestion> {
    const id = `sug_${randomBytes(8).toString("hex")}`;
    const connection = await this.pool.connect();
    try {
      if (audit) await connection.query("BEGIN");
      await connection.query(
        `INSERT INTO suggestions
         (id, tenant_id, target_kind, target_product_id, target_field, content, rationale,
          generated_by, source, prompt_version, review_status, previous_value, previous_status,
          input_tokens, output_tokens, estimated_usd_micros, created_by, target_site_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'llm_suggestion', $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
        [
          id,
          input.tenantId,
          input.target.kind,
          input.target.kind === "product" ? input.target.productId : null,
          input.target.field,
          input.content,
          input.rationale ?? null,
          input.generatedBy,
          input.promptVersion,
          input.reviewStatus,
          input.previousValue ?? null,
          input.previousStatus ?? null,
          input.cost.inputTokens,
          input.cost.outputTokens,
          input.cost.estimatedUsdMicros,
          input.createdBy,
          input.target.kind === "site" ? input.target.siteId ?? "site-default" : null,
        ],
      );
      if (audit) await this.writeAudit({ ...audit, resourceId: id }, connection);
      const rows = await connection.query("SELECT * FROM suggestions WHERE tenant_id = $1 AND id = $2", [input.tenantId, id]);
      const suggestion = this.mapPgSuggestion(rows.rows[0]);
      if (audit) await connection.query("COMMIT");
      return suggestion;
    } catch (error) {
      if (audit) await connection.query("ROLLBACK");
      throw error;
    } finally { connection.release(); }
  }

  async listSuggestions(tenantId: string, limit = 30): Promise<Suggestion[]> {
    const res = await this.pool.query(
      "SELECT * FROM suggestions WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT $2",
      [tenantId, limit],
    );
    return res.rows.map((r) => this.mapPgSuggestion(r));
  }

  async getSuggestion(tenantId: string, suggestionId: string): Promise<Suggestion | null> {
    const res = await this.pool.query(
      "SELECT * FROM suggestions WHERE tenant_id = $1 AND id = $2",
      [tenantId, suggestionId],
    );
    return res.rows[0] ? this.mapPgSuggestion(res.rows[0]) : null;
  }

  async updateSuggestionStatus(input: {
    tenantId: string;
    suggestionId: string;
    reviewStatus: Suggestion["reviewStatus"];
    previousValue?: string;
    previousStatus?: ProductStatus;
    decidedBy: string;
  }): Promise<Suggestion> {
    if (input.previousValue !== undefined) {
      await this.pool.query(
        "UPDATE suggestions SET review_status = $1, previous_value = $2, previous_status = $3, decided_by = $4, decided_at = NOW() WHERE tenant_id = $5 AND id = $6",
        [
          input.reviewStatus,
          input.previousValue,
          input.previousStatus ?? null,
          input.decidedBy,
          input.tenantId,
          input.suggestionId,
        ],
      );
    } else {
      await this.pool.query(
        "UPDATE suggestions SET review_status = $1, decided_by = $2, decided_at = NOW() WHERE tenant_id = $3 AND id = $4",
        [input.reviewStatus, input.decidedBy, input.tenantId, input.suggestionId],
      );
    }
    return (await this.getSuggestion(input.tenantId, input.suggestionId))!;
  }

  async saveShopifyConnection(input: {
    tenantId: string;
    shopDomain: string;
    encryptedToken?: string;
    maskedToken: string;
    encryptedWebhookSecret?: string;
    sandboxMode: boolean;
  }): Promise<ShopifyConnectionView> {
    await this.pool.query(
      `INSERT INTO shopify_connections
       (tenant_id, shop_domain, encrypted_token, masked_token, encrypted_webhook_secret, sandbox_mode, status, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'connected', NOW())
       ON CONFLICT(tenant_id) DO UPDATE SET
         shop_domain = EXCLUDED.shop_domain,
         encrypted_token = COALESCE(EXCLUDED.encrypted_token, shopify_connections.encrypted_token),
         masked_token = EXCLUDED.masked_token,
         encrypted_webhook_secret = COALESCE(EXCLUDED.encrypted_webhook_secret, shopify_connections.encrypted_webhook_secret),
         sandbox_mode = EXCLUDED.sandbox_mode,
         status = 'connected',
         updated_at = NOW()`,
      [
        input.tenantId,
        input.shopDomain,
        input.encryptedToken ?? null,
        input.maskedToken,
        input.encryptedWebhookSecret ?? null,
        input.sandboxMode,
      ],
    );
    const saved = await this.getShopifyConnection(input.tenantId);
    const { encryptedToken: _et, encryptedWebhookSecret: _ew, ...view } = saved!;
    return view;
  }

  async getShopifyConnection(tenantId: string): Promise<StoredShopifyConnection | null> {
    const res = await this.pool.query(
      "SELECT * FROM shopify_connections WHERE tenant_id = $1",
      [tenantId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      tenantId: String(r.tenant_id),
      shopDomain: String(r.shop_domain),
      maskedToken: String(r.masked_token),
      hasWebhookSecret: Boolean(r.encrypted_webhook_secret),
      sandboxMode: Boolean(r.sandbox_mode),
      status: String(r.status) as ShopifyConnectionView["status"],
      ...(r.last_synced_at
        ? { lastSyncedAt: new Date(String(r.last_synced_at)).toISOString() }
        : {}),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
      ...(r.encrypted_token ? { encryptedToken: String(r.encrypted_token) } : {}),
      ...(r.encrypted_webhook_secret
        ? { encryptedWebhookSecret: String(r.encrypted_webhook_secret) }
        : {}),
    };
  }

  async touchShopifyLastSynced(tenantId: string, iso: string): Promise<void> {
    await this.pool.query(
      "UPDATE shopify_connections SET last_synced_at = $1, updated_at = $1 WHERE tenant_id = $2",
      [iso, tenantId],
    );
  }

  async listShopifyMappings(tenantId: string): Promise<ShopifyProductMapping[]> {
    const res = await this.pool.query(
      "SELECT * FROM shopify_mappings WHERE tenant_id = $1 ORDER BY sku ASC",
      [tenantId],
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      tenantId: String(r.tenant_id),
      localProductId: String(r.local_product_id),
      sku: String(r.sku),
      shopifyProductId: String(r.shopify_product_id),
      shopifyVariantId: String(r.shopify_variant_id),
      shopifyInventoryItemId: String(r.shopify_inventory_item_id),
      lastSyncedAt: new Date(String(r.last_synced_at)).toISOString(),
      remoteUpdatedAt: new Date(String(r.remote_updated_at)).toISOString(),
      syncStatus: String(r.sync_status) as ShopifyProductMapping["syncStatus"],
      ...(r.conflict_json
        ? { conflict: r.conflict_json as ShopifyProductMapping["conflict"] }
        : {}),
    }));
  }

  async upsertShopifyMappings(
    tenantId: string,
    mappings: Array<Omit<ShopifyProductMapping, "id">>,
  ): Promise<ShopifyProductMapping[]> {
    for (const m of mappings) {
      await this.pool.query(
        `INSERT INTO shopify_mappings
         (id, tenant_id, local_product_id, sku, shopify_product_id, shopify_variant_id, shopify_inventory_item_id, last_synced_at, remote_updated_at, sync_status, conflict_json)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
         ON CONFLICT(tenant_id, local_product_id) DO UPDATE SET
           sku = EXCLUDED.sku,
           shopify_product_id = EXCLUDED.shopify_product_id,
           shopify_variant_id = EXCLUDED.shopify_variant_id,
           shopify_inventory_item_id = EXCLUDED.shopify_inventory_item_id,
           last_synced_at = EXCLUDED.last_synced_at,
           remote_updated_at = EXCLUDED.remote_updated_at,
           sync_status = EXCLUDED.sync_status,
           conflict_json = EXCLUDED.conflict_json`,
        [
          `map_${randomBytes(8).toString("hex")}`,
          tenantId,
          m.localProductId,
          m.sku,
          m.shopifyProductId,
          m.shopifyVariantId,
          m.shopifyInventoryItemId,
          m.lastSyncedAt,
          m.remoteUpdatedAt,
          m.syncStatus,
          m.conflict ? JSON.stringify(m.conflict) : null,
        ],
      );
    }
    return this.listShopifyMappings(tenantId);
  }

  private mapPgWebhookJob(r: Record<string, unknown>): ShopifyWebhookJob {
    return {
      id: String(r.id),
      tenantId: String(r.tenant_id),
      webhookId: String(r.webhook_id),
      topic: String(r.topic),
      status: String(r.status) as ShopifyWebhookJob["status"],
      attempts: Number(r.attempts),
      ...(r.last_error ? { lastError: String(r.last_error) } : {}),
      ...(r.next_retry_at
        ? { nextRetryAt: new Date(String(r.next_retry_at)).toISOString() }
        : {}),
      payloadSummary: String(r.payload_summary),
      createdAt: new Date(String(r.created_at)).toISOString(),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
  }

  async recordShopifyWebhookJob(input: {
    tenantId: string;
    webhookId: string;
    topic: string;
    status: ShopifyWebhookJob["status"];
    attempts: number;
    lastError?: string;
    nextRetryAt?: string;
    payloadSummary: string;
    payload: unknown;
  }): Promise<{ job: ShopifyWebhookJob; duplicate: boolean }> {
    const existing = await this.pool.query(
      "SELECT * FROM shopify_webhook_jobs WHERE tenant_id = $1 AND webhook_id = $2",
      [input.tenantId, input.webhookId],
    );
    if (existing.rows[0]) {
      return { job: this.mapPgWebhookJob(existing.rows[0]), duplicate: true };
    }
    const id = `whj_${randomBytes(8).toString("hex")}`;
    const res = await this.pool.query(
      `INSERT INTO shopify_webhook_jobs
       (id, tenant_id, webhook_id, topic, status, attempts, last_error, next_retry_at, payload_summary, payload_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
       RETURNING *`,
      [
        id,
        input.tenantId,
        input.webhookId,
        input.topic,
        input.status,
        input.attempts,
        input.lastError ?? null,
        input.nextRetryAt ?? null,
        input.payloadSummary,
        JSON.stringify(input.payload),
      ],
    );
    return { job: this.mapPgWebhookJob(res.rows[0]), duplicate: false };
  }

  async updateShopifyWebhookJob(input: {
    tenantId: string;
    jobId: string;
    status: ShopifyWebhookJob["status"];
    attempts: number;
    lastError?: string;
    nextRetryAt?: string;
  }): Promise<ShopifyWebhookJob | null> {
    const res = await this.pool.query(
      `UPDATE shopify_webhook_jobs
       SET status = $1, attempts = $2, last_error = $3, next_retry_at = $4, updated_at = NOW()
       WHERE tenant_id = $5 AND id = $6 RETURNING *`,
      [
        input.status,
        input.attempts,
        input.lastError ?? null,
        input.nextRetryAt ?? null,
        input.tenantId,
        input.jobId,
      ],
    );
    return res.rows[0] ? this.mapPgWebhookJob(res.rows[0]) : null;
  }

  async listShopifyWebhookJobs(tenantId: string, limit = 20, visible?: Set<string>): Promise<ShopifyWebhookJob[]> {
    const res = await this.pool.query(
      "SELECT * FROM shopify_webhook_jobs WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT $2",
      [tenantId, limit],
    );
    return res.rows.filter(r => !visible || permitsSiteReferences(r.payload_json,visible)).map(r => this.mapPgWebhookJob(r));
  }

  async getShopifyWebhookJobPayload(tenantId: string, jobId: string) {
    const res = await this.pool.query(
      "SELECT * FROM shopify_webhook_jobs WHERE tenant_id = $1 AND id = $2",
      [tenantId, jobId],
    );
    if (!res.rows[0]) return null;
    return {
      job: this.mapPgWebhookJob(res.rows[0]),
      payload: res.rows[0].payload_json,
    };
  }

  async getSchedulerConfig(tenantId: string): Promise<SchedulerConfig> {
    const res = await this.pool.query(
      "SELECT * FROM scheduler_configs WHERE tenant_id = $1",
      [tenantId],
    );
    const r = res.rows[0];
    if (!r) {
      return {
        enabled: false,
        intervalMinutes: 60,
        lowStockThreshold: 10,
        timezone: "UTC",
      };
    }
    return {
      enabled: Boolean(r.enabled),
      intervalMinutes: Number(r.interval_minutes),
      lowStockThreshold: Number(r.low_stock_threshold),
      timezone: String(r.timezone),
      ...(r.notify_webhook_url ? { notifyWebhookUrl: String(r.notify_webhook_url) } : {}),
      ...(r.last_run_at ? { lastRunAt: new Date(String(r.last_run_at)).toISOString() } : {}),
      ...(r.last_run_summary ? { lastRunSummary: String(r.last_run_summary) } : {}),
    };
  }

  async saveSchedulerConfig(
    tenantId: string,
    config: SchedulerConfig,
  ): Promise<SchedulerConfig> {
    await this.pool.query(
      `INSERT INTO scheduler_configs
       (tenant_id, enabled, interval_minutes, low_stock_threshold, timezone, notify_webhook_url, last_run_at, last_run_summary, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT(tenant_id) DO UPDATE SET
         enabled = EXCLUDED.enabled,
         interval_minutes = EXCLUDED.interval_minutes,
         low_stock_threshold = EXCLUDED.low_stock_threshold,
         timezone = EXCLUDED.timezone,
         notify_webhook_url = EXCLUDED.notify_webhook_url,
         last_run_at = COALESCE(EXCLUDED.last_run_at, scheduler_configs.last_run_at),
         last_run_summary = COALESCE(EXCLUDED.last_run_summary, scheduler_configs.last_run_summary),
         updated_at = NOW()`,
      [
        tenantId,
        config.enabled,
        config.intervalMinutes,
        config.lowStockThreshold,
        config.timezone,
        config.notifyWebhookUrl ?? null,
        config.lastRunAt ?? null,
        config.lastRunSummary ?? null,
      ],
    );
    return this.getSchedulerConfig(tenantId);
  }

  async listEnabledScheduledTenants(): Promise<string[]> {
    const res = await this.pool.query(
      "SELECT tenant_id FROM scheduler_configs WHERE enabled = TRUE",
    );
    return res.rows.map((r) => String(r.tenant_id));
  }
}
