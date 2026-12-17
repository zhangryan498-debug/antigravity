import { createHash } from "node:crypto";
import type { StagedFile } from "./adapter.js";
import { fail } from "./jobQueue.js";
import type { buildManifest } from "./manifest.js";

type Manifest = Pick<ReturnType<typeof buildManifest>, "bundleKey" | "files"> & { canonicalHost: string };
type Target = { environment: "preview" | "production"; hostname: string };
type Reply = { status: number; headers: Record<string, string>; body: Buffer };
export type FixedHandler = (host: string, path: string, method: string) => Reply;
export type ProbeTarget = Target & {
  exchange?: (serve: FixedHandler, host: string, path: string) => Promise<Reply>;
};

const security = {
  "content-security-policy": "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'none'",
  "x-content-type-options": "nosniff",
};

function headersFor(environment: Target["environment"], mime: string, versioned: boolean) {
  const image = mime.startsWith("image/");
  const immutable = versioned && (image || mime === "text/css");
  return {
    ...security,
    "content-type": image ? mime : mime + "; charset=utf-8",
    ...environment === "preview" ? {
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
      "referrer-policy": "no-referrer",
      "cross-origin-resource-policy": "same-origin",
    } : { "cache-control": immutable ? "public, max-age=300, immutable" : "no-cache" },
  };
}

// Internal only. The caller selects one verified map before dispatch. No request can select a release.
export function fixedHandler({ environment, hostname }: Target, manifest: Manifest,
                             files: ReadonlyMap<string, StagedFile>): FixedHandler {
  if (!hostname || !["preview", "production"].includes(environment) ||
      (environment === "production" && hostname !== manifest.canonicalHost)) fail("RELEASE_CHECK_FAILED");
  const prefix = "/v/" + manifest.bundleKey.slice(0, 16) + "/";
  const deny = (status: number) => ({ status, headers: { ...security, "cache-control": "no-store" }, body: Buffer.alloc(0) });
  return (host, path, method) => {
    if (host !== hostname || !path.startsWith("/") || /[^a-zA-Z0-9_./-]|\.\./.test(path)) return deny(404);
    if (method !== "GET" && method !== "HEAD") return deny(405);
    const versioned = path.startsWith(prefix);
    const key = path === "/" ? "index.html" : path.slice(versioned ? prefix.length : 1);
    const file = files.get(key);
    if (!file) return deny(404);
    return { status: 200, headers: headersFor(environment, file.mimeType, versioned),
      body: method === "HEAD" ? Buffer.alloc(0) : file.body };
  };
}

export async function probeFixedTarget(target: ProbeTarget, manifest: Manifest,
                                       files: ReadonlyMap<string, StagedFile>) {
  const serve = fixedHandler(target, manifest, files);
  const prefix = "/v/" + manifest.bundleKey.slice(0, 16) + "/";
  for (const file of manifest.files) {
    const paths = ["/" + file.path, prefix + file.path];
    if (file.path === "index.html") paths.push("/");
    for (const path of paths) {
      const reply = target.exchange ? await target.exchange(serve, target.hostname, path)
        : serve(target.hostname, path, "GET");
      const expected = headersFor(target.environment, file.mimeType, path.startsWith(prefix));
      if (reply.status !== 200 || reply.body.length !== file.bytes ||
          createHash("sha256").update(reply.body).digest("hex") !== file.sha256 ||
          Object.entries(expected).some(([name, value]) => reply.headers[name] !== value)) {
        fail("RELEASE_CHECK_FAILED");
      }
    }
  }
}
