import { SqliteRepository } from "../src/db/repository.js";
import { enqueueVerification } from "../src/modules/hosting/jobQueue.js";
import { mutateDomain } from "../src/modules/hosting/domainService.js";
import { executeDomainVerifyJob, suspendDomain, type DomainChecks } from "../src/modules/hosting/domainVerifier.js";
import { createHash, randomUUID } from "node:crypto";
import { createServer, get } from "node:http";
import { once } from "node:events";
import { format } from "node:url";
import * as fs from "node:fs/promises";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { harnessIngress, setHarnessOrigin, socketCounts } from "./v2-offline-guard.mjs";
import { fixedHandler, type FixedHandler, type ProbeTarget } from "../src/modules/hosting/serving.js";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { LocalHostingAdapter } from "../src/modules/hosting/localAdapter.js";
import { buildManifest, imagePath, sha256 } from "../src/modules/hosting/manifest.js";
import { deriveVerifiedAssetObjectKey, privateMediaStorage } from "../src/modules/hosting/mediaIntake.js";
import { generateKeyPairSync, sign } from "node:crypto";
import { createServer as createHttpsServer, request as httpsRequest } from "node:https";
import { storefront } from "../src/modules/hosting/serving.js";

vi.mock("node:fs/promises", { spy: true });

const bytes = Buffer.from([0, 255, 1, 2]);
const digest = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const binding = { mediaRefId: "photo", sanitizedSha256: digest(bytes), mimeType: "image/png",
  ext: "png", bytes: bytes.length };
const scope = { tenantId: "merchant", siteId: "shop", releaseId: "one" };
const rejected = { code: "RELEASE_CHECK_FAILED", message: "RELEASE_CHECK_FAILED" };

function fixture(brand = "Shop") {
  const seed = createDefaultStudioSeed();
  const input = { site: { ...seed.site, brand }, products: [
    { ...seed.products[0], media: [{ path: imagePath(binding), alt: "Photo" }] },
  ] };
  const bindings = [binding];
  return { ...scope, input, bindings, ...buildManifest(input, "shop.merchant.example", bindings) };
}

const memory = { sqlitePath: ":memory:", hostedDataDir: "unused-memory-directory" };
const media = { async *read() { yield bytes; } };

afterEach(() => {
  vi.unstubAllEnvs();
  const counts = socketCounts();
  expect(counts).toEqual({ attempts: counts.ingress, ingress: counts.ingress, unexpectedLocal: 0, external: 0 });
});

it("reopens every staged file after restart, isolates scopes and rejects disk corruption", async () => {
  const root = await mkdtemp(join(process.cwd(), ".m305a-"));
  try {
    const config = { sqlitePath: "offline.db", hostedDataDir: root };
    const storage = privateMediaStorage(root);
    const ref = fixture();
    const key = deriveVerifiedAssetObjectKey(scope, binding.sanitizedSha256);
    await storage.put(key, media.read());
    const adapter = new LocalHostingAdapter(config, storage);
    await Promise.all([adapter.stageRelease(ref), adapter.stageRelease(ref)]);
    expect(fs.link).toHaveBeenCalledTimes(2);
    await storage.remove(key);
    const restarted = new LocalHostingAdapter(config, storage, { environment: "production", hostname: production });
    await restarted.probeStagedRelease(ref);
    const wrongHost = new LocalHostingAdapter(config, storage, { environment: "production", hostname: preview });
    await expect(wrongHost.probeStagedRelease(ref)).rejects.toMatchObject(rejected);
    const files = await restarted.resolveServingMap(JSON.parse(JSON.stringify(ref)));
    expect(files.size).toBe(ref.files.length);
    for (const file of ref.files) {
      const staged = files.get(file.path)!;
      expect([staged.mimeType, staged.body.length, digest(staged.body)])
        .toEqual([file.mimeType, file.bytes, file.sha256]);
    }
    for (const field of ["tenantId", "siteId", "releaseId"]) {
      await expect(restarted.resolveServingMap({ ...ref, [field]: "other" })).rejects.toMatchObject(rejected);
    }
    await storage.put(key, media.read());
    await expect(restarted.stageRelease(fixture("Different"))).rejects.toMatchObject(rejected);
    expect((await restarted.resolveServingMap(ref)).size).toBe(files.size);
    const dir = join(root, "releases");
    const alias = join(root, "alias");
    await fs.mkdir(alias);
    await fs.symlink(dir, join(alias, "releases"), "junction");
    const linked = new LocalHostingAdapter({ ...config, hostedDataDir: alias }, storage);
    await expect(linked.resolveServingMap(ref)).rejects.toMatchObject(rejected);
    const entries = await readdir(dir);
    expect(entries).toHaveLength(1);
    const path = join(dir, entries[0]);
    const record = await fs.readFile(path);
    record[record.length - 1] ^= 1;
    await writeFile(path, record);
    await expect(restarted.resolveServingMap(ref)).rejects.toMatchObject(rejected);
    await expect(restarted.probeStagedRelease(ref)).rejects.toMatchObject(rejected);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("keeps memory staging private, immutable and independent of external settings", async () => {
  vi.clearAllMocks();
  vi.stubEnv("HOSTED_EXTERNAL_ENABLED", "false");
  const ref = fixture();
  const adapter = new LocalHostingAdapter(memory, media);
  await adapter.stageRelease(ref);
  const files = await adapter.resolveServingMap(ref);
  files.get("index.html")!.body.fill(0);
  await adapter.retireCaches(ref);
  await expect(adapter.stageRelease(fixture("Changed"))).rejects.toMatchObject(rejected);
  const again = await adapter.resolveServingMap(ref);
  expect(digest(again.get("index.html")!.body)).toBe(ref.files.find(f => f.path === "index.html")!.sha256);
  await expect(new LocalHostingAdapter(memory, media).resolveServingMap(ref)).rejects.toMatchObject(rejected);
  await expect(adapter.probeStagedRelease(ref)).rejects.toMatchObject(rejected);
  await expect(adapter.verifyDomain({ ...scope, hostname: "preview.merchant.example", environment: "preview" }))
    .rejects.toMatchObject({ code: "DOMAIN_NOT_READY" });
  for (const operation of [fs.mkdir, fs.open, fs.writeFile, fs.mkdtemp, fs.link, fs.readFile, fs.unlink]) {
    expect(operation).not.toHaveBeenCalled();
  }
});

it("rejects manifest drift and injected stage failures without publishing partial bytes", async () => {
  const ref = fixture();
  const adapter = new LocalHostingAdapter(memory, media);
  await expect(adapter.stageRelease({ ...ref, contentManifestSha256: sha256("other") })).rejects.toMatchObject(rejected);
  await expect(adapter.stageRelease({ ...ref, input: fixture("Other").input })).rejects.toMatchObject(rejected);
  await expect(adapter.resolveServingMap(ref)).rejects.toMatchObject(rejected);
  for (const read of [
    async function* stageFailure() { yield bytes; throw new Error("private media failure"); },
    async function* wrongBody() { yield Buffer.alloc(bytes.length); },
    async function* truncated() { yield bytes.subarray(1); },
  ]) {
    const faulty = new LocalHostingAdapter(memory, { read });
    await expect(faulty.stageRelease(ref)).rejects.toMatchObject(rejected);
    await expect(faulty.resolveServingMap(ref)).rejects.toMatchObject(rejected);
  }
});

const production = "shop.merchant.example";
const preview = "preview.merchant.example";
type Reply = ReturnType<FixedHandler>;

function gallery(brand: string) {
  const { input } = fixture(brand);
  const second = { ...binding, mediaRefId: "second", sanitizedSha256: digest(Buffer.from(bytes).reverse()) };
  const bindings = [binding, second];
  input.products.push({ ...input.products[0], sku: "second", media: [{ path: imagePath(second), alt: "Second" }] });
  return { ...scope, releaseId: brand, input, bindings, ...buildManifest(input, production, bindings) };
}

it.each(["preview", "production"] as const)("checks every private %s response before fixture activation", async environment => {
  const hostname = environment === "preview" ? preview : production;
  const target = { environment, hostname };
  const old = gallery("Old");
  const next = gallery("Next");
  const prefix = "/v/" + next.bundleKey.slice(0, 16) + "/";
  const observed = new Map<string, Reply>();
  let live: FixedHandler = () => ({ status: 404, headers: {}, body: Buffer.alloc(0) });
  let pending: { id: string; serve: FixedHandler } | undefined;
  let fault: ((reply: Reply) => void) | undefined;
  const server = createServer((req, res) => {
    const path = req.url!;
    const probe = pending && req.headers["x-fixture-id"] === pending.id ? pending : undefined;
    if (probe) pending = undefined;
    const reply = (probe?.serve ?? live)(req.headers.host!, path, req.method!);
    if (probe && path === prefix + imagePath(next.bindings[1])) fault?.(reply);
    res.writeHead(reply.status, reply.headers);
    res.end(reply.body);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing fixture address");
    const { port } = address;
    expect([4173, 4180, 43178, 43179, 43180, 43181]).not.toContain(port);
    const origin = format({ protocol: "http:", hostname: address.address, port });
    setHarnessOrigin(origin);
    function request(host: string, path: string, id?: string): Promise<Reply> {
      return harnessIngress(origin, () => new Promise<Reply>((resolve, reject) => {
        get({ host: "127.0.0.1", port, path, agent: false,
          headers: { host, ...(id && { "x-fixture-id": id }) } }, response => {
          const chunks: Buffer[] = [];
          response.on("data", chunk => chunks.push(chunk));
          response.on("error", reject);
          response.on("end", () => resolve({ status: response.statusCode!,
            headers: response.headers as Record<string, string>, body: Buffer.concat(chunks) }));
        }).on("error", reject);
      }));
    }
    const exchange: ProbeTarget["exchange"] = async (serve, host, path) => {
      pending = { id: randomUUID(), serve };
      if (path === prefix + "index.html" && (await request(host, path)).status !== 404) {
        throw new Error("Candidate visible during probe");
      }
      const reply = await request(host, path, pending.id);
      observed.set(path, reply);
      return reply;
    };
    const adapter = new LocalHostingAdapter(memory, {
      async *read(key) {
        yield key === deriveVerifiedAssetObjectKey(scope, binding.sanitizedSha256) ? bytes : Buffer.from(bytes).reverse();
      },
    }, { ...target, exchange });
    async function activate(ref: typeof old) {
      await adapter.probeStagedRelease(ref);
      live = fixedHandler(target, JSON.parse(ref.manifestJson), await adapter.resolveServingMap(ref));
    }
    await adapter.stageRelease(old);
    await activate(old);
    await adapter.stageRelease(next);
    const prior = digest((await request(hostname, "/")).body);
    expect(prior).toBe(old.files.find(f => f.path === "index.html")!.sha256);
    expect((await request(environment === "preview" ? production : preview, "/")).status).toBe(404);

    const faults: ((reply: Reply) => void)[] = [
      r => { r.body = Buffer.from(r.body).reverse(); },
      r => { r.status = 302; },
      r => { r.headers["content-type"] += "; charset=utf-8"; },
      r => { delete r.headers["content-security-policy"]; },
      r => { delete r.headers["x-content-type-options"]; },
      r => { delete r.headers["cache-control"]; },
    ];
    if (environment === "preview") {
      for (const name of ["referrer-policy", "x-robots-tag", "cross-origin-resource-policy"]) {
        faults.push(r => { delete r.headers[name]; });
      }
    }
    for (const inject of faults) {
      fault = inject;
      observed.clear();
      await expect(activate(next)).rejects.toMatchObject(rejected);
      expect(observed.has(prefix + imagePath(next.bindings[1]))).toBe(true);
      expect(digest((await request(hostname, "/")).body)).toBe(prior);
      expect((await request(hostname, prefix + "index.html")).status).toBe(404);
      for (const file of old.files) {
        const active = await request(hostname, "/v/" + old.bundleKey.slice(0, 16) + "/" + file.path);
        expect([active.status, digest(active.body)]).toEqual([200, file.sha256]);
      }
    }
    fault = undefined;
    observed.clear();
    await activate(next);
    expect(observed.size).toBe(17);
    const current = digest((await request(hostname, "/")).body);
    expect(current).not.toBe(prior);
    expect(current).toBe(next.files.find(f => f.path === "index.html")!.sha256);
    for (const file of next.files) {
      const paths = ["/" + file.path, prefix + file.path];
      if (file.path === "index.html") paths.push("/");
      for (const path of paths) {
        const reply = observed.get(path)!;
        expect([reply.status, digest(reply.body)]).toEqual([200, file.sha256]);
        const asset = /\.(png|css)$/.test(path);
        expect(reply.headers).toMatchObject({
          "content-type": file.mimeType + (path.endsWith(".png") ? "" : "; charset=utf-8"),
          "content-security-policy": "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'none'",
          "x-content-type-options": "nosniff",
          ...environment === "preview" ? {
            "cache-control": "no-store", "referrer-policy": "no-referrer",
            "x-robots-tag": "noindex, nofollow", "cross-origin-resource-policy": "same-origin",
          } : { "cache-control": asset && path.startsWith(prefix) ? "public, max-age=300, immutable" : "no-cache" },
        });
      }
    }
  } finally {
    setHarnessOrigin(undefined);
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

const instant = "2026-12-17T12:00:00.000Z";
const later = "2026-12-18T12:00:00.000Z";
const environments = ["preview","production"] as const;
type Env = typeof environments[number];
const owners: SqliteRepository[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const repo of owners.splice(0)) repo.db.close();
});

async function domainFixture(environment: Env) {
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date(instant));
  const repo = new SqliteRepository();
  owners.push(repo);
  const {db} = repo;
  const {tenant,user} = await repo.registerUserWithTenant({email:"domain@example.invalid",displayName:"Owner",
    password:randomUUID(),tenantName:"Shop"});
  const site = {tenantId:tenant.id,siteId:"site-default"};
  const actor = {...site,actorId:user.id,email:"domain@example.invalid",role:"owner" as const,traceId:"trace",now:instant};
  const old = "2026-12-16T12:00:00.000Z";
  const add = (id:string,env:Env,primary:number) => db.prepare(`INSERT INTO hosted_domains(tenant_id,site_id,id,
    environment,kind,hostname,is_primary,status,domain_generation,ownership_verified_at,tls_verified_at,expires_at,
    created_by,created_at,updated_at) VALUES (?,?,?,?,'custom',?,?,'ready',1,?,?,?,?,?,?)`)
    .run(tenant.id,site.siteId,id,env,id+".merchant.example",primary,old,old,"2026-12-17T13:00:00.000Z",user.id,old,old);
  for (const env of environments) add(env,env,1);
  const hash = "a".repeat(64);
  db.prepare(`INSERT INTO hosted_releases(tenant_id,site_id,id,release_number,kind,status,version,base_generation,
    source_workspace_revision,source_site_revision,renderer_version,canonical_host,canonical_domain_environment,
    canonical_domain_binding_id,preview_only_host,frozen_input_json,frozen_input_sha256,bundle_key,content_manifest_json,
    content_manifest_sha256,artifact_count,artifact_total_bytes,diff_summary_json,preflight_json,created_by,created_at,updated_at)
    VALUES (?,?,'fixed',1,'standard','draft',1,0,1,1,'1','production.merchant.example','production','production',0,
    '{}',?,?,'{}',?,1,1,'{}','{}',?,?,?)`).run(tenant.id,site.siteId,hash,hash,hash,user.id,old,old);
  db.prepare(`UPDATE site_environments SET current_release_id='fixed',generation=7,status='live',
    active_domain_binding_id=environment,active_domain_generation=1,active_bundle_key=?,active_content_manifest_sha256=?,
    health_status='healthy',health_source='pre_commit_probe',activated_at=?,updated_at=?`).run(hash,hash,old,old);
  const sibling = environment === "preview" ? "production" : "preview";
  const domain = (id:string=environment) => db.prepare("SELECT * FROM hosted_domains WHERE id=?").get(id)!;
  const env = (name:Env=environment) => db.prepare("SELECT * FROM site_environments WHERE environment=?").get(name)!;
  const rows = (table:string) => db.prepare("SELECT * FROM "+table).all();
  const fixed = () => [env(sibling),domain(sibling),...["hosted_releases","hosted_release_checks","hosted_activations",
    "hosted_failure_tasks"].map(rows)];
  const effects = () => [fixed(),env(),rows("audit_logs"),rows("outbox_events"),rows("hosted_site_event_streams")];
  const snapshot = () => [effects(),rows("hosted_domains"),rows("hosted_jobs")];
  const stable = fixed();
  const enqueue = async (id:string=environment) => ({...site,...await repo.mediaTransaction(site,
    enqueueVerification(actor,id,Number(domain(id).domain_generation)))});
  const job = (id:string) => db.prepare("SELECT * FROM hosted_jobs WHERE job_id=?").get(id)!;
  const host = environment+".merchant.example";
  const checks: DomainChecks = {
    expected: target => ({ownership:target.environment,addresses:["192.0.2.1","2001:db8::1"],cname:target.environment+".edge.example"}),
    txt: async name => name==="_businesshub."+host ? [environment] : [],
    ingress: async () => ({addresses:["192.0.2.1","2001:db8::1"]}),
    tls: async name => name===host,
  };
  const adapter = new LocalHostingAdapter({sqlitePath:":memory:",hostedDataDir:""},media,undefined,checks);
  const run = (j:{jobId:string}) => executeDomainVerifyJob(repo,{...site,jobId:j.jobId},adapter);
  const suspend = (cause:Parameters<typeof suspendDomain>[3],gen=1) =>
    repo.mediaTransaction(site,suspendDomain(actor,environment,gen,cause));
  function writer() {
    const before = env(), binding = domain();
    const audits = rows("audit_logs").length, events = rows("outbox_events").length;
    const seq = Number(rows("hosted_site_event_streams")[0].last_site_seq)+1;
    return (code:string|null,jobId?:string) => {
      const generation = Number(binding.domain_generation)+1;
      const status = !jobId ? "suspended" : code ? "failed" : "ready";
      expect(domain()).toEqual({...binding,status,domain_generation:generation,last_checked_at:instant,updated_at:instant,
        last_error_code:code,last_job_id:jobId ?? binding.last_job_id,
        ...(!code && {ownership_verified_at:instant,tls_verified_at:instant,expires_at:later})});
      const preserve = before.status==="degraded" && before.health_source!=="domain_monitor";
      expect(env()).toEqual({...before,active_domain_generation:generation,updated_at:instant,...(!preserve && {
        status:code ? "degraded" : "live",health_status:code ? "degraded" : "healthy",health_source:"domain_monitor",
        health_checked_at:instant,health_checked_generation:7,health_fresh_until:"2026-12-17T12:05:00.000Z",health_detail_code:code})});
      expect(fixed()).toEqual(stable);
      expect(rows("audit_logs")).toHaveLength(audits+1);
      expect(rows("outbox_events")).toHaveLength(events+1);
      expect(rows("hosted_site_event_streams")[0].last_site_seq).toBe(seq);
      const event = db.prepare("SELECT * FROM outbox_events ORDER BY rowid DESC LIMIT 1").get()!;
      expect(event.event_type).toBe("domain.v1.state_changed");
      expect(JSON.parse(String(event.payload_json))).toMatchObject({stream_seq:seq,data:{environment,
        domain_binding_id:environment,domain_generation:generation,is_primary:true,domain_status:status,reason_code:code}});
    };
  }
  return {repo,db,site,actor,add,domain,env,effects,snapshot,enqueue,job,checks,run,suspend,writer};
}

for (const env of environments) {
  it.each(["failed","dead_letter","missing audit"])(env+" handles admin removal during TLS for %s",async outcome => {
    const f = await domainFixture(env);
    const {tenantId,siteId} = f.site;
    const {userId,email} = await f.repo.upsertMemberRole({tenantId,email:"admin@example.invalid",role:"admin",password:randomUUID()});
    const traceId = randomUUID();
    const request = await f.repo.hosting({...f.site,actorId:userId,traceId,method:"POST",action:"verify",id:env,
      subPath:`/sites/${siteId}/hosting/domains/${env}/verify`,idemKey:randomUUID(),query:new URLSearchParams(),
      reserved:[],body:{environment:env,expectedDomainGeneration:1}});
    expect(request.status).toBe(202);
    const jobId = String(request.body.jobId);
    const attribution = {tenant_id:tenantId,actor_id:userId,actor_email:email,actor_role:"admin",
      resource_type:"domain",resource_id:env,trace_id:traceId};
    const audit = (action:string) => f.db.prepare("SELECT * FROM audit_logs WHERE action=?").all(action);
    expect(audit("hosting.verify")).toEqual([expect.objectContaining(attribution)]);
    if (outcome==="dead_letter") f.db.prepare("UPDATE hosted_jobs SET attempt=2 WHERE job_id=?").run(jobId);
    if (outcome==="missing audit") f.db.prepare("UPDATE hosted_jobs SET trace_id=? WHERE job_id=?").run(randomUUID(),jobId);
    const verify = f.writer();
    let claimed;
    f.checks.tls = async () => {
      await f.repo.removeMembership(tenantId,userId);
      claimed = f.snapshot();
      if (outcome==="dead_letter") throw Error("offline");
      return false;
    };
    if (outcome==="missing audit") {
      await expect(f.run({jobId})).rejects.toMatchObject({code:"INVALID_STATE"});
      expect(f.snapshot()).toEqual(claimed);
      return;
    }
    const code = outcome==="failed" ? "DOMAIN_NOT_READY" : "ADAPTER_UNAVAILABLE";
    expect(await f.run({jobId})).toBe(outcome);
    expect(f.job(jobId)).toMatchObject({status:outcome,safe_error_code:code,lease_expires_at:null});
    verify(code,jobId);
    expect(audit("hosting.domain_verify")).toEqual([expect.objectContaining(attribution)]);
    expect(f.db.prepare("SELECT actor_id,trace_id FROM outbox_events WHERE event_type='domain.v1.state_changed'").all())
      .toEqual([{actor_id:userId,trace_id:traceId}]);
    const done = f.snapshot();
    expect(await f.run({jobId})).toBe(outcome);
    expect(f.snapshot()).toEqual(done);
  });

  it.each(["TXT","ingress","TLS","A","AAAA","CNAME"])(env+" verifies %s independently",async kind => {
    const f = await domainFixture(env);
    const j = await f.enqueue(), verify = f.writer();
    if (kind==="TXT") f.checks.txt = async () => ["wrong"];
    if (kind==="TLS") f.checks.tls = async () => false;
    if (kind==="ingress") f.checks.ingress = async () => ({addresses:["192.0.2.1","192.0.2.2"]});
    if (kind==="CNAME") f.checks.ingress = async () => ({addresses:[],cname:env+".edge.example."});
    if (kind==="A" || kind==="AAAA") f.checks.ingress = async () => ({addresses:[kind==="A"?"192.0.2.1":"2001:db8::1"]});
    const error = kind==="ingress" ? "DOMAIN_DNS_MISMATCH" : ["TXT","TLS"].includes(kind) ? "DOMAIN_NOT_READY" : null;
    expect(await f.run(j)).toBe(error ? "failed" : "succeeded");
    verify(error,j.jobId);
    const done = f.snapshot();
    vi.setSystemTime(new Date(later));
    await f.run(j);
    expect(f.snapshot()).toEqual(done);
  });

  for (const cause of ["DOMAIN_PROOF_EXPIRED","DOMAIN_PROOF_SUSPENDED"] as const) {
    it.each([true,false])(env+" "+cause+" then retry and recover, unrelated alert %s",async alert => {
      const f = await domainFixture(env);
      if (alert) f.db.prepare(`UPDATE site_environments SET status='degraded',health_status='degraded',
        health_source='post_commit_monitor',health_detail_code='OTHER' WHERE environment=?`).run(env);
      expect(await f.suspend("DOMAIN_PROOF_EXPIRED")).toEqual({changed:false});
      if (cause==="DOMAIN_PROOF_EXPIRED") f.db.prepare("UPDATE hosted_domains SET expires_at=? WHERE id=?").run(instant,env);
      const verify = f.writer();
      await f.suspend(cause);
      verify(cause);
      const saved = f.snapshot();
      await f.suspend(cause);
      await f.suspend(cause,2);
      expect(f.snapshot()).toEqual(saved);
      const j = await f.enqueue(), before = f.domain(), effects = f.effects();
      const tls = f.checks.tls;
      f.checks.tls = async () => {throw Error("private diagnostic");};
      expect(await f.run(j)).toBe("queued");
      expect(f.job(j.jobId)).toMatchObject({safe_error_code:"ADAPTER_UNAVAILABLE",lease_epoch:1,attempt:1,
        next_run_at:"2026-12-17T12:00:01.000Z",progress_json:JSON.stringify({attempt:1,code:"ADAPTER_UNAVAILABLE"})});
      expect(f.domain()).toEqual({...before,retry_count:1,last_checked_at:instant});
      expect(f.effects()).toEqual(effects);
      const waiting = f.snapshot();
      await f.run(j);
      expect(f.snapshot()).toEqual(waiting);
      f.db.prepare("UPDATE hosted_jobs SET next_run_at=?").run(instant);
      f.checks.tls = tls;
      const recovered = f.writer();
      expect(await f.run(j)).toBe("succeeded");
      expect(f.job(j.jobId).lease_epoch).toBe(2);
      recovered(null,j.jobId);
    });
  }

  it.each(["live","degraded"])(env+" rejects active replacement while %s",async status => {
    const f = await domainFixture(env);
    f.add("candidate",env,0);
    f.db.prepare("UPDATE site_environments SET status=? WHERE environment=?").run(status,env);
    const before = f.snapshot();
    await expect(f.repo.mediaTransaction(f.site,mutateDomain(f.actor,"candidate",{action:"promote",environment:env,
      expectedDomainGeneration:1,expectedEnvironmentGeneration:7,expectedIncumbentPrimaryId:env,
      expectedIncumbentPrimaryGeneration:1}))).rejects.toMatchObject({code:"LIVE_RELEASE_HOST_MISMATCH",statusCode:409});
    expect(f.snapshot()).toEqual(before);
  });

  it.each(["running","queued"])(env+" exhausts %s work once",async status => {
    const f = await domainFixture(env);
    const j = await f.enqueue(), verify = f.writer();
    f.db.prepare("UPDATE hosted_jobs SET status=?,attempt=?,lease_epoch=2,lease_expires_at=?")
      .run(status,status==="running"?3:2,instant);
    f.checks.txt = async () => {throw Error("offline");};
    expect(await f.run(j)).toBe("dead_letter");
    verify("ADAPTER_UNAVAILABLE",j.jobId);
    const done = f.snapshot();
    expect(await f.run(j)).toBe("dead_letter");
    expect(f.snapshot()).toEqual(done);
  });
}

it("discards stale worker results at lease equality and on epoch change",async () => {
  const f = await domainFixture("preview");
  const j = await f.enqueue();
  for (const sql of ["lease_expires_at='"+instant+"'","lease_epoch=lease_epoch+1"]) {
    let saved;
    f.checks.tls = async () => {
      f.db.exec("UPDATE hosted_jobs SET "+sql);
      saved = f.snapshot();
      return true;
    };
    expect(await f.run(j)).toBe("running");
    expect(f.snapshot()).toEqual(saved);
  }
});

it("rolls back the entire completion on outbox failure",async () => {
  const f = await domainFixture("production");
  const j = await f.enqueue();
  f.db.exec("CREATE TRIGGER reject_event BEFORE INSERT ON outbox_events BEGIN SELECT RAISE(ABORT,'blocked'); END");
  let claimed;
  f.checks.tls = async () => {claimed=f.snapshot(); return true;};
  await expect(f.run(j)).rejects.toThrow(/blocked/);
  expect(f.snapshot()).toEqual(claimed);
});

it.each([
  ["ready",later,1,"succeeded",null],
  ["ready",instant,1,"failed","DOMAIN_PROOF_EXPIRED"],
  ["ready",null,1,"failed","DOMAIN_NOT_READY"],
  ["tls_pending",later,1,"failed","DOMAIN_NOT_READY"],
  ["failed",later,1,"failed","DOMAIN_DNS_MISMATCH"],
  ["suspended",later,3,"dead_letter","DOMAIN_PROOF_SUSPENDED"],
  ["retired",later,1,"failed","VERSION_CONFLICT"],
  ["competitor",later,1,"failed","VERSION_CONFLICT"],
] as const)("reconciles %s with expiry %s without replay",async (state,expiry,attempt,status,code) => {
  const f = await domainFixture("preview");
  const j = await f.enqueue();
  f.db.prepare("UPDATE hosted_jobs SET status='running',lease_expires_at=?,attempt=?,lease_epoch=4").run(instant,attempt);
  f.db.prepare(`UPDATE hosted_domains SET domain_generation=2,status=?,expires_at=?,last_job_id=?,last_error_code=?,
    is_primary=? WHERE id='preview'`).run(state==="competitor"?"ready":state,expiry,state==="competitor"?null:j.jobId,
      state==="failed" || state==="suspended" ? code : null,state==="retired"?0:1);
  const before = [f.effects(),f.domain()];
  const probe = vi.fn(f.checks.txt);
  f.checks.txt = probe;
  expect(await f.run(j)).toBe(status);
  expect(f.job(j.jobId)).toMatchObject({status,safe_error_code:code});
  expect(probe).not.toHaveBeenCalled();
  expect([f.effects(),f.domain()]).toEqual(before);
});

for (const env of environments) {
  it(env+" verifies a pending candidate without changing either active binding",async () => {
    const f = await domainFixture(env);
    f.add("candidate",env,0);
    f.db.exec(`UPDATE hosted_domains SET status='pending_ownership',ownership_verified_at=NULL,tls_verified_at=NULL,
      expires_at=NULL WHERE id='candidate'`);
    const before = [f.env(),f.domain(),f.env("preview"),f.env("production")];
    const j = await f.enqueue("candidate");
    f.checks.txt = async name => name==="_businesshub.candidate.merchant.example" ? [env] : [];
    f.checks.tls = async name => name==="candidate.merchant.example";
    expect(await f.run(j)).toBe("succeeded");
    expect(f.domain("candidate")).toMatchObject({status:"ready",domain_generation:2,is_primary:0,last_job_id:j.jobId});
    expect([f.env(),f.domain(),f.env("preview"),f.env("production")]).toEqual(before);
  });

  it.each(["failed","dead_letter"])(env+" retains unrelated degradation on %s",async status => {
    const f = await domainFixture(env);
    f.db.prepare(`UPDATE site_environments SET status='degraded',health_status='degraded',health_source='post_commit_monitor',
      health_detail_code='OTHER' WHERE environment=?`).run(env);
    const j = await f.enqueue(), verify = f.writer();
    if (status==="dead_letter") f.db.exec("UPDATE hosted_jobs SET attempt=2");
    f.checks.ingress = async () => ({addresses:[],cname:"wrong.edge.example"});
    expect(await f.run(j)).toBe(status);
    verify("DOMAIN_DNS_MISMATCH",j.jobId);
  });

  it(env+" preserves null lifecycle error and reacquires expired work",async () => {
    const f = await domainFixture(env);
    const j = await f.enqueue(), before = f.domain(), effects = f.effects();
    f.db.prepare("UPDATE hosted_jobs SET status='running',lease_epoch=1,attempt=1,lease_expires_at=?").run(instant);
    f.checks.txt = async () => {throw Error("offline");};
    expect(await f.run(j)).toBe("queued");
    expect(f.job(j.jobId)).toMatchObject({lease_epoch:2,attempt:2});
    expect(f.domain()).toEqual({...before,retry_count:1,last_checked_at:instant,last_error_code:null});
    expect(f.effects()).toEqual(effects);
  });
}

it.each(["ownership_verified_at","tls_verified_at"])("rejects incomplete ready proof missing %s",async column => {
  const f = await domainFixture("production");
  const j = await f.enqueue();
  f.db.prepare(`UPDATE hosted_domains SET domain_generation=2,last_job_id=?,${column}=NULL WHERE id='production'`).run(j.jobId);
  const before = [f.effects(),f.domain()];
  expect(await f.run(j)).toBe("failed");
  expect(f.job(j.jobId).safe_error_code).toBe("DOMAIN_NOT_READY");
  expect([f.effects(),f.domain()]).toEqual(before);
});

// Small self-signed Ed25519 fixture. No persisted private key, subprocess or trust-store changes.
function credentials() {
  const {publicKey, privateKey} = generateKeyPairSync("ed25519");
  function der(tag: number, ...parts: Buffer[]) {
    const body = Buffer.concat(parts);
    const n = body.length;
    return Buffer.concat([Buffer.from([tag,...(n < 128 ? [n] : n < 256 ? [129,n] : [130,n >> 8,n])]),body]);
  }
  const seq = (...parts: Buffer[]) => der(48,...parts);
  const alg = seq(der(6,Buffer.from("2b6570","hex")));
  const name = seq(der(49,seq(der(6,Buffer.from("550403","hex")),der(12,Buffer.from(production)))));
  const names = seq(...[production,preview].map(host => der(130,Buffer.from(host))));
  const san = seq(der(6,Buffer.from("551d11","hex")),der(4,names));
  const tbs = seq(der(160,der(2,Buffer.from([2]))),der(2,Buffer.from([1])),alg,name,
    seq(der(23,Buffer.from("240101000000Z")),der(23,Buffer.from("491231235959Z"))),name,
    publicKey.export({format:"der",type:"spki"}),der(163,seq(san)));
  const cert = seq(tbs,alg,der(3,Buffer.from([0]),sign(null,tbs,privateKey)));
  return {key: privateKey.export({format:"pem",type:"pkcs8"}),
    cert: "-----BEGIN CERTIFICATE-----\n"+cert.toString("base64")+"\n-----END CERTIFICATE-----\n"};
}

async function liveFixture() {
  vi.stubEnv("HOSTED_EXTERNAL_ENABLED","false");
  const {db,site,actor} = await domainFixture("production");
  const {tenantId:t,siteId:s} = site;
  const adapter = new LocalHostingAdapter(memory,media);
  const retired = vi.spyOn(adapter,"retireCaches");
  const current = {...fixture(),...site,releaseId:"current"};
  const prior = {...fixture("Prior"),...site,releaseId:"prior"};
  const hash = binding.sanitizedSha256;
  db.prepare("UPDATE hosted_domains SET hostname=? WHERE environment='production'").run(production);
  db.exec("UPDATE hosted_domains SET expires_at='2027-01-01T00:00:00.000Z'");
  db.prepare(`INSERT INTO hosted_asset_objects VALUES (?,?,?,'image/png',1,1,4,'tier1_structural',0,'tier1_double_pass','now')`).run(t,s,hash);
  db.prepare(`INSERT INTO hosted_media_uploads(tenant_id,site_id,upload_id,product_id,media_ref_id,source_revision,input_sha256,
    consent_recorded,validation_state,sanitized_sha256,uploaded_by,created_at,updated_at)
    VALUES (?,?,'upload','sku','photo',1,?,1,'verified',?,'device-one','now','now')`).run(t,s,hash,hash);
  for (const r of [prior,current]) {
    await adapter.stageRelease(r);
    db.prepare(`INSERT INTO hosted_releases(tenant_id,site_id,id,release_number,kind,status,version,base_generation,
      source_workspace_revision,source_site_revision,renderer_version,canonical_host,canonical_domain_environment,
      canonical_domain_binding_id,preview_only_host,frozen_input_json,frozen_input_sha256,bundle_key,content_manifest_json,
      content_manifest_sha256,artifact_count,artifact_total_bytes,diff_summary_json,preflight_json,created_by,created_at,updated_at)
      VALUES (?,?,?,?,'standard','draft',1,0,1,1,'1',?,'production','production',0,
      ?,?,?,?,?,?,?,'{}','{}',?,?,?)`).run(t,s,r.releaseId,r===prior?2:3,production,r.frozenInputJson,
      r.frozenInputSha256,r.bundleKey,r.manifestJson,r.contentManifestSha256,r.files.length,r.total,actor.actorId,instant,instant);
    const pdp = r.files.find(file => file.path.startsWith("products/"))!;
    db.prepare(`INSERT INTO hosted_release_items(tenant_id,site_id,release_id,item_kind,stable_item_id,ordinal,
      source_version,change_type,public_snapshot_json,output_path,content_sha256) VALUES (?,?,?,'product','sku',1,'1','added','{}',?,?)`).run(t,s,r.releaseId,pdp.path,pdp.sha256);
    db.prepare("INSERT INTO hosted_release_assets VALUES (?,?,?,'sku','photo','upload',?)").run(t,s,r.releaseId,hash);
  }
  db.prepare(`UPDATE site_environments SET current_release_id='current',active_bundle_key=?,
    active_content_manifest_sha256=?`).run(current.bundleKey,current.contentManifestSha256);
  db.prepare(`INSERT INTO hosted_jobs(tenant_id,site_id,job_id,operation,target_id,status,stage,expected_release_version,
    expected_generation,initiating_actor_id,max_attempts,next_run_at,trace_id,created_at,updated_at)
    VALUES (?,?,'job','production_publish','current','succeeded','done',1,6,?,1,'now','trace','now','now')`).run(t,s,actor.actorId);
  db.prepare(`INSERT INTO hosted_activations(tenant_id,site_id,environment,generation,base_generation,operation,job_id,
    previous_release_id,new_release_id,domain_binding_id,domain_generation,policy_version,frozen_input_sha256,bundle_key,
    content_manifest_sha256,actor_id,approved_by,approved_domain_environment,approved_domain_binding_id,
    approved_domain_generation,approved_policy_version,approval_digest,occurred_at)
    SELECT tenant_id,site_id,'production',7,6,'publish','job','prior',id,'production',1,'v1',frozen_input_sha256,bundle_key,
    content_manifest_sha256,created_by,'reviewer','production','production',1,'v1',bundle_key,?
    FROM hosted_releases WHERE id='current'`).run(instant);
  const revoke = (kind:string,id:string,scope:string|null) => db.prepare(`INSERT INTO hosted_content_revocations
    (tenant_id,revocation_id,site_id,target_kind,target_id,reason,revoked_by,revoked_at)
    VALUES (?,?,?,?,?,'withdrawn',?,?)`).run(t,randomUUID(),scope,kind,id,actor.actorId,instant);
  const asset = (r:typeof current) => "/v/"+r.bundleKey.slice(0,16)+"/"+imagePath(binding);
  return {db,adapter,retired,revoke,current,prior,active:asset(current),grace:asset(prior),site};
}

async function withHttps(check: (get: (host:string,path:string,method?:string,headers?:Record<string,string>) =>
    Promise<Reply>, f: Awaited<ReturnType<typeof liveFixture>>, authorize: ReturnType<typeof vi.fn>) => Promise<void>,
    limit = 600) {
  const before = socketCounts();
  const f = await liveFixture();
  expect(socketCounts()).toEqual(before);
  const authorize = vi.fn(async (_access: unknown, cookie:string) => cookie === "preview=fixture");
  const tls = credentials();
  const server = createHttpsServer(tls,storefront(f.db,f.adapter,{authorize},"studio.example",limit));
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("No fixture address");
    const {port} = addr;
    expect([4173,4180,43178,43179,43180,43181]).not.toContain(port);
    const origin = format({protocol:"https:",hostname:addr.address,port});
    setHarnessOrigin(origin);
    await check((host,path,method="GET",headers={}) => harnessIngress(origin,() => new Promise<Reply>((resolve,reject) => {
      httpsRequest({host:"127.0.0.1",port,servername:host,ca:tls.cert,agent:false,path,method,headers:{host,...headers}},res => {
        const chunks: Buffer[] = [];
        res.on("data",chunk => chunks.push(chunk));
        res.on("error",reject);
        res.on("end",() => resolve({status:res.statusCode!,headers:res.headers as Record<string,string>,body:Buffer.concat(chunks)}));
      }).on("error",reject).end();
    })),f,authorize);
  } finally {
    setHarnessOrigin(undefined);
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

it("serves only the bound HTTPS host and rechecks preview access on every resource", () =>
  withHttps(async (request,f,authorize) => {
    const page = await request(production,"/");
    expect(page.status).toBe(200);
    expect(page.headers["cache-control"]).toBe("no-cache");
    expect(page.headers["set-cookie"]).toBeUndefined();
    expect(page.headers["access-control-allow-credentials"]).toBeUndefined();
    const cookie = {cookie:"preview=fixture"};
    for (const [path,method,status] of [["/","GET",200],[f.active,"HEAD",200],[f.active,"GET",403],["/","POST",405]] as const) {
      const reply = await request(preview,path,method,status===403 ? {cookie:"studio=fixture"} : cookie);
      expect(reply.status).toBe(status);
      expect(reply.headers).toMatchObject({"cache-control":"no-store","x-robots-tag":"noindex, nofollow",
        "referrer-policy":"no-referrer","cross-origin-resource-policy":"same-origin","x-content-type-options":"nosniff",
        "content-security-policy":page.headers["content-security-policy"]});
      if (method==="HEAD" || status!==200) expect(reply.body.length).toBe(0);
    }
    expect(authorize).toHaveBeenCalledTimes(3);
    expect(authorize.mock.calls[0][0]).toMatchObject({...f.site,hostname:preview,domainBindingId:"preview",
      domainGeneration:1,previewGeneration:7,bundleKey:f.current.bundleKey,releaseId:"current"});
    for (const headers of [{host:preview},{host:"unknown.example"},{"x-forwarded-host":preview}])
      expect((await request(production,"/","GET",headers)).status).toBe(404);
    for (const path of ["/%2e%2e/","/%252f","/manifest.json","/workspace.json","/assets/","/%00","/%5c","/api/"])
      expect((await request(production,path)).status).toBe(404);
    expect((await request(production,"/%69ndex.html")).status).toBe(200);
    f.db.exec("UPDATE hosted_domains SET domain_generation=2 WHERE environment='preview'");
    expect((await request(preview,"/","GET",cookie)).status).toBe(410);
    expect((await request(production,"/")).status).toBe(200);
  }));

it("limits storefront requests without weakening denial headers", () => withHttps(async request => {
  expect((await request(production,"/")).status).toBe(200);
  const limited = await request(preview,"/");
  expect(limited.status).toBe(429);
  expect(limited.headers["cache-control"]).toBe("no-store");
},1));

it("ends asset-only grace at exactly 24h independently of the downstream 300s lifetime", () =>
  withHttps(async (request,f) => {
    vi.setSystemTime(Date.parse(later)-1);
    for (const path of [f.active,f.grace,f.grace.replace(imagePath(binding),"assets/site.css")]) {
      const response = await request(production,path);
      expect(response.status).toBe(200);
      expect(response.headers["cache-control"]).toBe("public, max-age=300, immutable");
      if (path.endsWith(".png")) expect(response.body).toEqual(bytes);
    }
    expect((await request(production,f.grace.replace(imagePath(binding),"index.html"))).status).toBe(404);
    expect(f.retired).not.toHaveBeenCalled();
    vi.setSystemTime(Date.parse(later));
    expect((await request(production,f.grace)).status).toBe(410);
    expect(f.retired).toHaveBeenCalledWith(expect.objectContaining({releaseId:"prior"}));
    expect((await request(production,f.active)).status).toBe(200);
  }));

it("retires active and grace assets immediately after unpublish", () => withHttps(async (request,f) => {
  for (const path of [f.active,f.grace]) expect((await request(production,path)).status).toBe(200);
  f.db.exec(`INSERT INTO hosted_activations(tenant_id,site_id,environment,generation,base_generation,
    operation,previous_release_id,policy_version,actor_id,occurred_at)
    SELECT tenant_id,site_id,environment,8,7,'unpublish',new_release_id,policy_version,actor_id,occurred_at
    FROM hosted_activations WHERE generation=7;
    UPDATE site_environments SET generation=8,current_release_id=NULL,status='unpublished',active_domain_binding_id=NULL,
      active_domain_generation=NULL,active_bundle_key=NULL,active_content_manifest_sha256=NULL,health_status='unobserved',
      health_source='none',activated_at=NULL WHERE environment='production'`);
  for (const path of [f.active,f.grace,"/"]) expect((await request(production,path)).status).toBe(410);
  for (const releaseId of ["current","prior"]) expect(f.retired).toHaveBeenCalledWith(expect.objectContaining({releaseId}));
}));

for (const kind of ["release","product","asset"]) {
  it.each(["site","tenant"])("checks fresh "+kind+" revocation for %s on active and grace reads", level =>
    withHttps(async (request,f) => {
      const scopeId = level==="site" ? f.site.siteId : null;
      f.revoke(kind,"unrelated",scopeId);
      for (const path of [f.active,f.grace]) expect((await request(production,path)).status).toBe(200);
      if (kind==="release") {
        f.revoke(kind,"prior",scopeId);
        expect((await request(production,f.active)).status).toBe(200);
        f.revoke(kind,"current",scopeId);
      } else f.revoke(kind,kind==="product"?"sku":binding.sanitizedSha256,scopeId);
      for (const path of [f.active,f.grace,"/"]) {
        const reply = await request(production,path);
        expect([reply.status,reply.body.length,reply.headers["cache-control"]]).toEqual([410,0,"no-store"]);
      }
      expect((await request(preview,f.active,"HEAD",{cookie:"preview=fixture"})).status).toBe(410);
      for (const releaseId of ["current","prior"]) expect(f.retired).toHaveBeenCalledWith(expect.objectContaining({releaseId}));
    }));
}

it("denies a revocation committed during the staged read", () => withHttps(async (request,f) => {
  const read = f.adapter.resolveServingMap.bind(f.adapter);
  vi.spyOn(f.adapter,"resolveServingMap").mockImplementationOnce(async ref => {
    const files = await read(ref);
    f.revoke("release",ref.releaseId,null);
    return files;
  });
  expect((await request(production,"/")).status).toBe(410);
  expect(f.retired).toHaveBeenCalledOnce();
}));
