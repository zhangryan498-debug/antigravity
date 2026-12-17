import type { Binding } from "./manifest.js";
import type { Site } from "./mediaIntake.js";
import type { FrozenInput } from "./renderer.js";

export type ReleaseRef = Site & { releaseId: string; manifestJson: string; contentManifestSha256: string };
export type StageInput = ReleaseRef & { input: FrozenInput; bindings: Binding[] };
export type StagedFile = { mimeType: string; body: Buffer };

// Callers select a fixed release from site_environments or a private probe target.
export interface HostingAdapter {
  stageRelease(release: StageInput): Promise<void>;
  probeStagedRelease(release: ReleaseRef): Promise<void>;
  verifyDomain(domain: Site & { environment: "preview" | "production"; hostname: string }): Promise<void>;
  resolveServingMap(release: ReleaseRef): Promise<ReadonlyMap<string, StagedFile>>;
  retireCaches(release: ReleaseRef): Promise<void>;
}
