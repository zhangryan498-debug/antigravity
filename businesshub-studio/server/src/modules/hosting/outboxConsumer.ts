import type { Repository, Row } from "../../db/repository.js";
import { fail, type Operation } from "./jobQueue.js";

type Delivery = {
  tenant_id: string; site_id: string; event_id: string; stream_seq: number;
  type: string; occurred_at: string; version: number; data: unknown;
};
type Rows = Record<string, Row>;
type State = {
  environments: Record<string, number>;
  releases: Record<string, [number, number]>;
  domains: Record<string, number>;
  projection: { environments: Rows; releases: Rows; domains: Rows; activations: Rows; failures: Rows };
};

function empty(): State {
  return { environments: {}, releases: {}, domains: {},
    projection: { environments: {}, releases: {}, domains: {}, activations: {}, failures: {} } };
}

function fields(data: unknown): Row {
  if (!data || typeof data !== "object" || Array.isArray(data)) fail("INVALID_STATE");
  return data as Row;
}

function id(value: unknown) {
  if (typeof value !== "string" || !value.length) fail("INVALID_STATE");
  return value;
}

function integer(value: unknown, minimum = 1) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) fail("INVALID_STATE");
  return value;
}

function environment(value: unknown) {
  if (value !== "preview" && value !== "production") fail("INVALID_STATE");
  return value;
}

const releaseTypes = new Set(["created", "submitted", "approved", "rejected", "failed", "preview_ready", "published", "rolled_back", "unpublished"]
  .map(action => "release.v1." + action));

function put<T>(map: Record<string, T>, key: string, value: NoInfer<T>) {
  Object.defineProperty(map, key, { value, enumerable: true, configurable: true, writable: true });
}

function applyRelease(state: State, data: unknown, seq: number) {
  const r = fields(data);
  const row = {
    release_id: id(r.release_id), release_number: integer(r.release_number), release_version: integer(r.release_version),
    status: id(r.status), kind: id(r.kind), bundle_key: id(r.bundle_key), content_manifest_sha256: id(r.content_manifest_sha256),
    approval_digest: r.approval_digest == null ? null : id(r.approval_digest),
    safe_error_code: r.safe_error_code == null ? null : id(r.safe_error_code),
  };
  const key = row.release_id;
  const prior = Object.hasOwn(state.releases, key) ? state.releases[key] : undefined;
  if (prior && (row.release_version < prior[0] || (row.release_version === prior[0] && seq <= prior[1]))) return false;
  put(state.releases, key, [row.release_version, seq]);
  put(state.projection.releases, key, row);
  return true;
}

const domainStatuses = new Set(["pending_ownership", "verified_ownership", "tls_pending", "ready", "failed", "suspended", "retired"]);
const scope = " WHERE tenant_id=? AND site_id=?";

function applyDomain(state: State, data: unknown) {
  const d = fields(data);
  const status = id(d.domain_status);
  if (!domainStatuses.has(status) || typeof d.is_primary !== "boolean") fail("INVALID_STATE");
  const row = {
    environment: environment(d.environment), domain_binding_id: id(d.domain_binding_id), hostname: id(d.hostname),
    domain_generation: integer(d.domain_generation), domain_status: status, is_primary: d.is_primary,
    reason_code: d.reason_code === null ? null : id(d.reason_code),
  };
  const key = row.domain_binding_id;
  const prior = Object.hasOwn(state.domains, key) ? state.domains[key] : 0;
  if (row.domain_generation <= prior) return;
  put(state.domains, key, row.domain_generation);
  put(state.projection.domains, key, row);
  return row;
}

function* refreshDomain(state: State, keys: string[], data: unknown): Operation<void> {
  const binding = applyDomain(state, data);
  if (!binding) return;
  const env = state.projection.environments[binding.environment];
  if (!env || (env.status !== "live" && env.status !== "degraded") || !env.current_release_id ||
    env.active_domain_binding_id !== binding.domain_binding_id) return;
  const [auth] = yield ["SELECT * FROM site_environments" + scope + " AND environment=?", ...keys, binding.environment];
  if (!auth || auth.generation !== env.generation || auth.current_release_id !== env.current_release_id ||
    auth.active_domain_binding_id !== env.active_domain_binding_id ||
    !(Number(auth.active_domain_generation) > Number(env.active_domain_generation))) return;
  for (const field of ["active_domain_generation", "status", "health_status", "health_source", "health_checked_at",
    "health_fresh_until", "health_checked_generation", "health_detail_code", "updated_at"]) env[field] = auth[field];
}

function activation(state: State, row: Row) {
  state.projection.activations[row.environment + ":" + row.generation] = row;
}

function* failures(state: State, keys: string[]): Operation<void> {
  const tasks = yield ["SELECT * FROM hosted_failure_tasks" + scope, ...keys];
  for (const task of tasks) put(state.projection.failures, String(task.release_id), task);
}

function* rebuild(keys: string[], seq: number): Operation<State> {
  const state = empty();
  const releases = yield [`SELECT id AS release_id,release_number,version AS release_version,status,kind,
    bundle_key,content_manifest_sha256,approval_digest,safe_error_code FROM hosted_releases` + scope, ...keys];
  for (const row of releases) applyRelease(state, row, seq);
  const domains = yield [`SELECT id AS domain_binding_id,environment,hostname,domain_generation,status AS domain_status,
    is_primary,last_error_code AS reason_code FROM hosted_domains` + scope, ...keys];
  for (const row of domains) applyDomain(state, { ...row, is_primary: Boolean(row.is_primary) });
  const environments = yield ["SELECT * FROM site_environments" + scope, ...keys];
  for (const row of environments) {
    const name = String(row.environment);
    state.environments[name] = Number(row.generation);
    state.projection.environments[name] = row;
  }
  const history = yield ["SELECT * FROM hosted_activations" + scope, ...keys];
  for (const row of history) activation(state, row);
  yield* failures(state, keys);
  return state;
}

function* applyEvent(state: State, keys: string[], event: Delivery): Operation<void> {
  if (event.type === "domain.v1.state_changed") return yield* refreshDomain(state, keys, event.data);
  const data = fields(event.data);
  const removed = event.type === "release.v1.unpublished";
  // Unpublish clears the pointer only. The previous release keeps its status and version.
  const changed = !removed && applyRelease(state, data, event.stream_seq);
  if (event.type === "release.v1.rolled_back") {
    const { displaced_release_id: old, displaced_release_version: version } = data;
    if (old === null && version === null) return;
    const key = id(old);
    if (key === data.release_id || key !== data.previous_release_id) fail("INVALID_STATE");
    const prior = Object.hasOwn(state.projection.releases, key) ? state.projection.releases[key] : undefined;
    // A consumer may have started after the incumbent was published.
    const immutable = prior ?? (yield [`SELECT id AS release_id,release_number,kind,bundle_key,
      content_manifest_sha256,approval_digest,safe_error_code FROM hosted_releases` + scope + " AND id=?", ...keys, key])[0];
    if (!immutable) fail("INVALID_STATE");
    applyRelease(state, { ...immutable, release_version: integer(version), status: "rolled_back" }, event.stream_seq);
    return;
  }
  if (event.type === "release.v1.failed" && changed) yield* failures(state, keys);
  if (!removed && event.type !== "release.v1.preview_ready" && event.type !== "release.v1.published") return;
  const name = environment(data.environment);
  const p = removed ? {
    generation: integer(data.generation), domain_binding_id: null, domain_generation: null,
    release_id: null, bundle_key: null, content_manifest_sha256: null,
  } : {
    generation: integer(data.generation, 0), domain_binding_id: id(data.domain_binding_id),
    domain_generation: integer(data.domain_generation), release_id: id(data.release_id),
    bundle_key: id(data.bundle_key), content_manifest_sha256: id(data.content_manifest_sha256),
  };
  if (p.generation <= (state.environments[name] ?? -1)) return;
  const [auth] = yield ["SELECT * FROM site_environments" + scope + " AND environment=?", ...keys, name];
  // A delayed switch must not import a later pointer or binding measurement.
  const matches = auth && auth.generation === p.generation && auth.current_release_id === p.release_id &&
    auth.active_domain_binding_id === p.domain_binding_id && auth.active_domain_generation === p.domain_generation;
  state.projection.environments[name] = matches ? auth : {
    tenant_id: event.tenant_id, site_id: event.site_id, environment: name, generation: p.generation,
    current_release_id: p.release_id, status: removed ? "unpublished" : "live", active_domain_binding_id: p.domain_binding_id,
    active_domain_generation: p.domain_generation, active_bundle_key: p.bundle_key,
    active_content_manifest_sha256: p.content_manifest_sha256, activated_at: removed ? null : event.occurred_at, updated_at: event.occurred_at,
    health_status: removed ? "unobserved" : "unknown", health_source: "none", health_checked_at: null,
    health_checked_generation: null, health_detail_code: null, health_fresh_until: null,
  };
  state.environments[name] = p.generation;
  const [entry] = yield ["SELECT * FROM hosted_activations" + scope + " AND environment=? AND generation=?",
    ...keys, name, p.generation];
  if (entry) activation(state, entry);
  if (name === "production") yield* failures(state, keys);
}

export function createOutboxConsumer(repo: Pick<Repository, "mediaTransaction">, consumer: string) {
  return (event: Delivery) => repo.mediaTransaction({ tenantId: event.tenant_id }, consume(consumer, event));
}

// mediaTransaction serializes writers before the first read (SQLite BEGIN IMMEDIATE).
function* consume(consumer: string, event: Delivery): Operation<{ outcome: "duplicate" | "contiguous" | "gap" | "late" }> {
  const { event_id: eventId, stream_seq: seq, tenant_id: tenant, site_id: site } = event;
  const [seen] = yield ["SELECT 1 FROM hosted_event_consumer_receipts WHERE consumer_id=? AND event_id=?", consumer, eventId];
  if (seen) return { outcome: "duplicate" };
  if (event.version !== 1 || !Number.isSafeInteger(seq) || seq < 1 ||
    (event.type !== "domain.v1.state_changed" && !releaseTypes.has(event.type))) fail("INVALID_STATE");
  const key = [consumer, tenant, site];
  const [cursor] = yield [`SELECT last_applied_site_seq,resource_watermarks_json FROM hosted_event_consumer_cursors
    WHERE consumer_id=? AND tenant_id=? AND site_id=?`, ...key];
  const last = Number(cursor?.last_applied_site_seq ?? 0);
  const outcome = seq > last + 1 ? "gap" : seq > last ? "contiguous" : "late";
  const keys = [tenant, site];
  let state: State;
  if (outcome === "gap") state = yield* rebuild(keys, seq);
  else {
    state = cursor ? JSON.parse(String(cursor.resource_watermarks_json)) : empty();
    yield* applyEvent(state, keys, event);
  }
  const now = new Date().toISOString();
  yield [`INSERT INTO hosted_event_consumer_receipts(consumer_id,tenant_id,site_id,event_id,stream_seq,applied_at)
    VALUES (?,?,?,?,?,?)`, ...key, eventId, seq, now];
  // Store the read model beside its guards in migration 010's scoped cursor.
  yield [`INSERT INTO hosted_event_consumer_cursors(consumer_id,tenant_id,site_id,last_applied_site_seq,
    resource_watermarks_json,updated_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT(consumer_id,tenant_id,site_id) DO UPDATE SET last_applied_site_seq=excluded.last_applied_site_seq,
    resource_watermarks_json=excluded.resource_watermarks_json,updated_at=excluded.updated_at`,
    ...key, Math.max(last, seq), JSON.stringify(state), now];
  return { outcome };
}
