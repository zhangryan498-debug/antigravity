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
