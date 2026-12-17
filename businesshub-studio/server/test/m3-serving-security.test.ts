import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { socketCounts } from "./v2-offline-guard.mjs";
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
  expect(socketCounts().attempts).toBe(0);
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
    const restarted = new LocalHostingAdapter(config, storage);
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
