import { verifyProof, type DomainChecks } from "./domainVerifier.js";
import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, readFile, realpath, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { HostingAdapter, ReleaseRef, StageInput, StagedFile } from "./adapter.js";
import { fail } from "./jobQueue.js";
import { buildManifest, imagePath, sha256 } from "./manifest.js";
import { deriveVerifiedAssetObjectKey, maxBytes, type PrivateStorage } from "./mediaIntake.js";
import { render } from "./renderer.js";
import { probeFixedTarget, type ProbeTarget } from "./serving.js";

function releaseKey({tenantId, siteId, releaseId}: ReleaseRef) {
  if (!tenantId || !siteId || !releaseId) fail("RELEASE_CHECK_FAILED");
  return sha256(JSON.stringify([tenantId, siteId, releaseId]));
}

// One immutable record per release. The digest binds the ordered bytes to the DB manifest.
function unpack(ref: ReleaseRef, record: Buffer) {
  const digest = sha256(ref.manifestJson);
  if (digest !== ref.contentManifestSha256 || !record.subarray(0, 64).equals(Buffer.from(digest))) {
    fail("RELEASE_CHECK_FAILED");
  }
  const files = new Map<string, StagedFile>();
  let offset = 64;
  for (const file of JSON.parse(ref.manifestJson).files) {
    const body = record.subarray(offset, offset + file.bytes);
    if (files.has(file.path) || body.length !== file.bytes ||
        createHash("sha256").update(body).digest("hex") !== file.sha256) fail("RELEASE_CHECK_FAILED");
    files.set(file.path, { mimeType: file.mimeType, body });
    offset += file.bytes;
  }
  if (offset !== record.length) fail("RELEASE_CHECK_FAILED");
  return files;
}

async function pack(ref: StageInput, media: Pick<PrivateStorage, "read">) {
  const { input, bindings, manifestJson } = ref;
  const { canonicalHost } = JSON.parse(manifestJson);
  const manifest = buildManifest(input, canonicalHost, bindings);
  if (manifest.manifestJson !== manifestJson || manifest.contentManifestSha256 !== ref.contentManifestSha256) {
    fail("RELEASE_CHECK_FAILED");
  }
  const images = new Set(bindings.map(imagePath));
  const used = new Set(input.products.flatMap(p => p.media.map(m => m.path)));
  if (used.size !== images.size || [...used].some(path => !images.has(path))) fail("RELEASE_CHECK_FAILED");
  const pages = new Map(render(input, manifest.bundleKey, canonicalHost).map(f => [f.path, f.content]));
  const record = Buffer.alloc(64 + manifest.total);
  let offset = record.write(ref.contentManifestSha256, "ascii");
  for (const file of manifest.files) {
    const page = pages.get(file.path);
    if (page !== undefined) {
      offset += record.write(page, offset, "utf8");
      continue;
    }
    const ext = file.mimeType === "image/jpeg" ? "jpg" : file.mimeType.slice(6);
    if (!["image/png", "image/webp", "image/jpeg"].includes(file.mimeType) ||
        file.path !== "images/" + file.sha256 + "." + ext ||
        !Number.isSafeInteger(file.bytes) || file.bytes < 1 || file.bytes > maxBytes) fail("RELEASE_CHECK_FAILED");
    let remaining = file.bytes;
    for await (const chunk of media.read(deriveVerifiedAssetObjectKey(ref, file.sha256))) {
      remaining -= chunk.length;
      if (remaining < 0) fail("RELEASE_CHECK_FAILED");
      record.set(chunk, offset);
      offset += chunk.length;
    }
    if (remaining) fail("RELEASE_CHECK_FAILED");
  }
  if (offset !== record.length) fail("RELEASE_CHECK_FAILED");
  unpack(ref, record);
  return record;
}

export class LocalHostingAdapter implements HostingAdapter {
  private readonly memory = new Map<string, Buffer>();
  private readonly directory?: string;

  constructor(config: { sqlitePath: string; hostedDataDir: string },
              private readonly media: Pick<PrivateStorage, "read">,
              private readonly target?: ProbeTarget,
              private readonly checks?: DomainChecks) {
    if (target) this.target = { ...target };
    if (config.sqlitePath !== ":memory:") {
      if (!config.hostedDataDir) fail("RELEASE_CHECK_FAILED");
      this.directory = join(config.hostedDataDir, "releases");
    }
  }

  async stageRelease(release: StageInput) {
    try {
      const ref = { ...release };
      const key = releaseKey(ref);
      const record = await pack(ref, this.media);
      if (!this.directory) {
        const existing = this.memory.get(key);
        if (!existing) this.memory.set(key, record);
        else if (!existing.equals(record)) fail("RELEASE_CHECK_FAILED");
        return;
      }
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const path = join(this.directory, key);
      const temp = join(this.directory, randomUUID());
      const handle = await open(temp, "wx", 0o600);
      try {
        try { await handle.writeFile(record); }
        finally { await handle.close(); }
        // Publish only complete bytes. Concurrent retries cannot replace the winner.
        try { await link(temp, path); }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "EEXIST" ||
              !(await readFile(path)).equals(record)) fail("RELEASE_CHECK_FAILED");
        }
      } finally {
        await unlink(temp);
      }
    } catch {
      fail("RELEASE_CHECK_FAILED");
    }
  }

  async resolveServingMap(release: ReleaseRef) {
    try {
      const ref = { ...release };
      const key = releaseKey(ref);
      let record: Buffer | undefined;
      if (this.directory) {
        const path = resolve(this.directory, key);
        if (await realpath(path) !== path) fail("RELEASE_CHECK_FAILED");
        record = await readFile(path);
      } else record = this.memory.get(key);
      if (!record) fail("RELEASE_CHECK_FAILED");
      return unpack(ref, this.directory ? record : Buffer.from(record));
    } catch {
      fail("RELEASE_CHECK_FAILED");
    }
  }

  async probeStagedRelease(release: ReleaseRef): Promise<void> {
    try {
      if (!this.target) fail("RELEASE_CHECK_FAILED");
      const ref = { ...release };
      const files = await this.resolveServingMap(ref);
      await probeFixedTarget(this.target, JSON.parse(ref.manifestJson), files);
    } catch {
      fail("RELEASE_CHECK_FAILED");
    }
  }

  async verifyDomain(domain: Parameters<HostingAdapter["verifyDomain"]>[0]): Promise<void> {
    if (!this.checks) fail("DOMAIN_NOT_READY");
    await verifyProof(domain, this.checks);
  }

  async retireCaches(_release: ReleaseRef) {
    // Local reads always revalidate the record. There is no separate response cache.
  }
}
