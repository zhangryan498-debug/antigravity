import { HostedPublishingPanel } from "../HostedPublishingPanel";
import { Icon, type IconName } from "../Icon";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, vi } from "vitest";
import { DomainCards, domainSetup, HostedDomainSection } from "../HostedDomainSection";
import { CloudRequestGuard, SiteRequestFence } from "./cloudRequestGuard";
import type { CloudSession } from "./cloudClient";

import { expect, it } from "vitest";
import { formatHostedError, HOSTED_ERROR_PARTS, HOSTED_FALLBACK_ERROR_COPY } from "../p14ErrorCopy";
import { CloudApiError } from "./cloudClient";
import { hostingErrors } from "./hostedPublishing";
import { IMAGES_STAY_LOCAL_SENTENCE } from "./imageStorage";

it("uses the approved JSON backup notice", () => {
  expect(IMAGES_STAY_LOCAL_SENTENCE).toBe(
    "Images are not included in JSON backups. Keep your original image files so you can add them again after restoring a backup on another device.",
  );
});

it("covers every hosted error with three Chinese parts and no diagnostic details", () => {
  expect(Object.keys(hostingErrors)).toHaveLength(36);
  expect(Object.keys(HOSTED_ERROR_PARTS).sort()).toEqual(Object.keys(hostingErrors).sort());
  for (const [code, statusCode] of Object.entries(hostingErrors)) {
    const parts = HOSTED_ERROR_PARTS[code as keyof typeof hostingErrors];
    expect(parts).toHaveLength(3);
    for (const part of parts) expect(part).toMatch(/[一-鿿].*。$/);
    const err = new CloudApiError({ code, statusCode, message: "raw message", traceId: "internal-id" });
    err.stack = "private stack";
    const copy = formatHostedError(err);
    expect(copy).toBe(parts.join(""));
    expect(copy).toBe(formatHostedError(code));
    expect(copy).not.toMatch(/raw message|private stack|internal-id|[45][0-9]{2}|[A-Z]+_[A-Z]+/);
  }
});

it("uses safe copy for unknown, inherited and malformed codes", () => {
  for (const code of ["UNKNOWN", "constructor", "__proto__", null, 503, ["SITE_NOT_FOUND"]]) {
    expect(formatHostedError({ code, message: "raw message" })).toBe(HOSTED_FALLBACK_ERROR_COPY);
  }
  expect(formatHostedError(new Error("raw message"))).toBe(HOSTED_FALLBACK_ERROR_COPY);
  expect(formatHostedError(null)).toBe(HOSTED_FALLBACK_ERROR_COPY);
});

const session: CloudSession = {
  token: "demo",
  role: "owner",
  permissions: [],
  user: { id: "user", email: "", displayName: "" },
  tenant: { id: "tenant", name: "", slug: "", dailyBudgetUsdMicros: 0, aiCircuitOpen: false },
};
const scope = { accountId: "user", tenantId: "tenant", siteId: "site" };
const env = {
  environment: "preview",
  generation: 7,
  status: "empty",
  currentReleaseId: null,
  activeDomainBindingId: null,
  activeDomainGeneration: null,
  activeBundleKey: null,
  activeContentManifestSha256: null,
  activatedAt: null,
  activeHostname: null,
  primaryHostname: null,
  primaryProofReady: false,
  activeProofReady: false,
  measuredHealth: {
    status: "unobserved",
    source: "none",
    checkedAt: null,
    freshUntil: null,
    generationChecked: null,
    detailCode: null,
  },
} as const;
const candidate = {
  id: "private-id",
  environment: "preview",
  kind: "custom",
  hostname: "shop.example.org",
  isPrimary: false,
  domainGeneration: 3,
  status: "pending_ownership",
  ownershipVerifiedAt: null,
  tlsVerifiedAt: null,
  lastCheckedAt: null,
  expiresAt: null,
  challengeExpiresAt: "2035-01-01T00:00:00Z",
  lastErrorCode: null,
  proofReady: false,
  dnsVerified: false,
  challengeInstructions: { type: "TXT", name: "_businesshub.shop.example.org" },
} as const;
const job = {
  jobId: "private-job",
  targetId: candidate.id,
  stage: "",
  attempt: 1,
  traceId: "trace",
  status: "running",
  safeErrorCode: null,
};
type View = Parameters<typeof DomainCards>[0]["view"];
function harness() {
  const guard = new CloudRequestGuard(session);
  const fence = new SiteRequestFence(guard, scope);
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({}));
  const update = vi.fn<(v: View) => void>();
  const setup = domainSetup(session, "site", update, fence, fetcher);
  const view = () => update.mock.calls.at(-1)![0];
  const reply = (value: unknown, status = 200) =>
    fetcher.mockResolvedValueOnce(Response.json(value, { status }));
  function list(...domains: unknown[]) {
    reply({ environments: [env, { ...env, environment: "production", generation: 8 }] });
    reply({ domains });
  }
  return {
    ...setup,
    guard,
    fence,
    fetcher,
    update,
    reply,
    list,
    view,
    html: () => renderToStaticMarkup(createElement(DomainCards, { view: view(), run: setup.run })),
    body: () => JSON.parse(String(fetcher.mock.calls.at(-3)![1]?.body)),
  };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each(["preview", "production"] as const)(
  "sets up the first %s domain with fresh generations",
  async (environment) => {
    vi.useFakeTimers();
    for (const name of ["localStorage", "sessionStorage", "indexedDB"]) {
      vi.stubGlobal(
        name,
        new Proxy(
          {},
          {
            get() {
              throw new Error("storage access");
            },
          },
        ),
      );
    }
    const h = harness();
    const index = environment === "preview" ? 0 : 1;
    const slot = () => h.view().slots[index];
    const domain = { ...candidate, environment };
    const base = {
      environment,
      expectedEnvironmentGeneration: 7 + index,
      expectedIncumbentPrimaryId: null,
      expectedIncumbentPrimaryGeneration: 0,
    };
    h.list();
    await h.run({ kind: "refresh" });
    expect(h.html()).toContain("添加预览环境域名");
    expect(h.html()).toContain("添加正式环境域名");
    h.reply(domain);
    h.list(domain);
    await h.run({ kind: "register", slot: slot(), hostname: domain.hostname });
    expect(h.body()).toEqual({ ...base, hostname: domain.hostname });
    expect(h.html()).toContain(domain.challengeInstructions.name);
    expect(h.html()).toContain(domain.challengeExpiresAt);
    expect(h.html()).toContain("待验证所有权");
    expect(h.html()).not.toContain("设为主域名");
    const verified = {
      ...domain,
      domainGeneration: 4,
      proofReady: true,
      status: "ready",
      challengeInstructions: null,
      ownershipVerifiedAt: "2026-01-01T00:00:00Z",
      tlsVerifiedAt: "2026-01-02T00:00:00Z",
      expiresAt: "2099-01-01T00:00:00Z",
    };
    h.reply({ jobId: job.jobId, targetId: domain.id, statusPath: "ignored" });
    h.reply(job);
    h.reply({ ...job, status: "succeeded" });
    h.list(verified);
    const pending = h.run({ kind: "verify", slot: slot() });
    expect(h.html()).toContain('aria-busy="true"');
    await h.run({ kind: "refresh" });
    await vi.advanceTimersByTimeAsync(2000);
    await pending;
    expect(JSON.parse(String(h.fetcher.mock.calls[5][1]?.body))).toEqual({
      environment,
      expectedDomainGeneration: 3,
    });
    expect(h.fetcher.mock.calls.filter(([url]) => String(url).endsWith("/jobs/private-job"))).toHaveLength(2);
    for (const field of [
      verified.ownershipVerifiedAt,
      verified.tlsVerifiedAt,
      verified.expiresAt,
      "已就绪",
      "设为主域名",
      "<svg",
    ]) {
      expect(h.html()).toContain(field);
    }
    expect(h.html()).not.toContain("private-");
    const primary = { ...verified, isPrimary: true };
    h.reply(primary);
    h.list(primary);
    await h.run({ kind: "promote", slot: slot() });
    expect(h.body()).toEqual({ ...base, expectedDomainGeneration: 4 });
    expect(h.html()).not.toContain("设为主域名");
    expect(h.html()).toContain("（主域名）");
    const calls = h.fetcher.mock.calls.length;
    await h.run({ kind: "promote", slot: slot() });
    expect(h.fetcher.mock.calls).toHaveLength(calls);
  },
);

it("renders localized Shopify rejection and hides diagnostics", async () => {
  const h = harness();
  h.list();
  await h.run({ kind: "refresh" });
  h.reply(
    {
      error: {
        code: "PLATFORM_MANAGED_DOMAIN_UNSUPPORTED_FOR_STUDIO_HOSTING",
        message: "private diagnostic",
      },
    },
    422,
  );
  await h.run({ kind: "register", hostname: "demo.myshopify.com", slot: h.view().slots[0] });
  expect(h.html()).toContain(
    "不支持第三方平台域名。*.myshopify.com 等地址属于平台，Studio 不能在其上发布。改用你自己拥有的自定义域名。",
  );
  expect(h.html()).toContain('name="hostname"');
  expect(h.html()).not.toMatch(/422|private diagnostic/);
  expect(renderToStaticMarkup(createElement(HostedDomainSection, { session: null, siteId: "site" }))).toBe(
    "",
  );
});

it.each(["accountId", "tenantId", "siteId", "logout", "unmount"])(
  "discards late job results and errors on %s",
  async (change) => {
    for (const fail of [false, true]) {
      const h = harness();
      h.list(candidate);
      await h.run({ kind: "refresh" });
      h.reply({ jobId: job.jobId, targetId: candidate.id, statusPath: "ignored" });
      let finish!: () => void;
      let started!: () => void;
      const requested = new Promise<void>((resolve) => {
        started = resolve;
      });
      h.fetcher.mockImplementationOnce(
        () =>
          new Promise((resolve, reject) => {
            finish = () =>
              fail ? reject(new Error("late")) : resolve(Response.json({ ...job, status: "succeeded" }));
            started();
          }),
      );
      const work = h.run({ kind: "verify", slot: h.view().slots[0] });
      await requested;
      const before = h.update.mock.calls.length;
      if (change === "logout") h.guard.noteSession(null);
      else if (change === "unmount") h.cancel();
      else h.fence.noteScope({ ...scope, [change]: "other" });
      finish();
      await work;
      expect(h.update.mock.calls).toHaveLength(before);
      expect(h.fetcher).toHaveBeenCalledTimes(4);
      h.cancel();
      expect(h.fetcher.mock.calls[3][1]?.signal?.aborted).toBe(true);
    }
  },
);

it("renders Chinese hostname validation guidance on both inputs", async () => {
  const h = harness();
  h.list();
  await h.run({ kind: "refresh" });
  const inputs = h.html().match(/<input\b[^>]*name="hostname"[^>]*>/g) ?? [];
  expect(inputs).toHaveLength(2);
  for (const input of inputs) {
    const title = input.match(/title="([^"]*)"/)?.[1];
    expect(title).toBe("域名只能含字母、数字、点和连字符");
    expect(title).not.toContain("?");
  }
});

const accepted = { jobId: job.jobId, targetId: candidate.id, statusPath: "ignored" };
const dnsError = "DOMAIN_DNS_MISMATCH";
const failedDomain = { ...candidate, status: "failed", lastErrorCode: dnsError, domainGeneration: 4 };

it.each(["failed", "dead_letter"])("refreshes after %s and retries with the new generation", async (status) => {
  const h = harness();
  h.list(candidate);
  await h.run({ kind: "refresh" });
  h.reply(accepted, 202);
  h.reply({ ...job, status, safeErrorCode: dnsError });
  h.list(failedDomain);
  await h.run({ kind: "verify", slot: h.view().slots[0] });
  expect(h.fetcher.mock.calls.slice(4).map(([url]) => url)).toEqual([
    expect.stringMatching(/\/environments$/),
    expect.stringMatching(/\/domains$/),
  ]);
  expect(h.html()).toContain("验证失败");
  expect(h.html()).toContain(">检查记录</button>");
  expect(h.view().error).toBe(formatHostedError(dnsError));
  h.reply(accepted, 202);
  h.reply({ ...job, status: "succeeded" });
  h.list({ ...candidate, domainGeneration: 5, status: "verified_ownership" });
  await h.run({ kind: "verify", slot: h.view().slots[0] });
  expect(JSON.parse(String(h.fetcher.mock.calls[6][1]?.body)).expectedDomainGeneration).toBe(4);
  expect(h.view().error).toBeUndefined();
});

it("keeps the job error and removes stale actions if reconciliation fails", async () => {
  const h = harness();
  h.list(candidate);
  await h.run({ kind: "refresh" });
  h.reply(accepted, 202);
  h.reply({ ...job, status: "failed", safeErrorCode: dnsError });
  h.reply({ environments: [env] });
  h.reply({}, 503);
  await h.run({ kind: "verify", slot: h.view().slots[0] });
  expect(h.fetcher).toHaveBeenCalledTimes(6);
  expect(h.view().slots).toEqual([]);
  expect(h.html()).not.toContain(">检查记录</button>");
  expect(h.view().error).toBe(formatHostedError(dnsError));
  expect(h.html()).toContain('<p role="alert">域名的 DNS 设置不正确。');
});

it.each(["cancel", "timeout"])("bounds job polling and clears timers on %s", async (outcome) => {
  vi.useFakeTimers();
  const h = harness();
  h.list(candidate);
  await h.run({ kind: "refresh" });
  h.reply(accepted, 202);
  for (let i = 0; i < 30; i++) h.reply(job);
  h.list(failedDomain);
  const work = h.run({ kind: "verify", slot: h.view().slots[0] });
  await vi.advanceTimersByTimeAsync(0);
  if (outcome === "cancel") h.cancel();
  expect(vi.getTimerCount()).toBe(outcome === "timeout" ? 1 : 0);
  await vi.advanceTimersByTimeAsync(60000);
  await work;
  expect(h.fetcher).toHaveBeenCalledTimes(outcome === "timeout" ? 35 : 4);
  if (outcome === "timeout") {
    expect(h.view().error).toBe(HOSTED_FALLBACK_ERROR_COPY);
    expect(h.view().slots[0].domain).toEqual(failedDomain);
  }
  expect(vi.getTimerCount()).toBe(0);
});

type CardEnvironment = Parameters<typeof HostedPublishingPanel>[0]["environments"][number];
const production: CardEnvironment = { ...env, environment: "production", currentReleaseId: "private-release" };

function cards(overrides: Partial<CardEnvironment> = {}) {
  return renderToStaticMarkup(createElement(HostedPublishingPanel, {
    environments: [{ ...production, ...overrides }, env],
    releases: [{ id: "private-release", releaseNumber: 42 }],
  }));
}

function expectChip(html: string, label: string, name: IconName, tone: string) {
  const icon = renderToStaticMarkup(createElement(Icon, { name, size: 12 }));
  expect(icon).toContain('aria-hidden="true"');
  expect(html).toContain('class="status-chip status-' + tone + '" role="status">' + icon + label + '</span>');
}

it("C1 orders reversed environments and labels both read-only regions", () => {
  const html = cards({ status: "live" });
  expect(html).toContain('aria-label="托管发布"');
  expect(html).toMatch(/aria-labelledby="([^"]+)"><h3 id="\1">预览环境<\/h3>.*尚未发布.*aria-labelledby="([^"]+)"><h3 id="\2">正式环境<\/h3>.*线上版本.*已上线/);
  expect(html.match(/role="status"/g)).toHaveLength(4);
  expect(html).not.toMatch(/<button|<a |tabindex|role="alert"|SEO|可用率|访问速度/);
});

it.each([
  ["empty", "尚未发布", "circle", "neutral", "此环境还没有任何版本。"],
  ["live", "已上线", "globe", "success", "此环境正在对外提供 v42。"],
  ["degraded", "运行异常", "alert", "danger", "线上版本仍在，但检测发现问题。"],
  ["unpublished", "已下线", "pause", "neutral", "此环境已停止对外提供页面。"],
] as const)("C2 environment %s", (status, label, icon, tone, explanation) => {
  const html = cards({ status }).split("正式环境")[1];
  expectChip(html, label, icon, tone);
  expect(html).toContain(explanation);
  expect(html.includes("v42")).toBe(["live", "degraded"].includes(status));
  expect(html).not.toMatch(/private-release|v7|\{version\}/);
});

it.each([
  ["healthy", "运行正常", "check", "success", "pre_commit_probe", "发布前检测", "最近一次检测（2026-12-20 10:00:00 协调世界时）正常。"],
  ["stale", "检测已过期", "clock", "warning", "post_commit_monitor", "发布后监测", "检测结果已超过有效期，当前状况未确认。"],
  ["unobserved", "尚未检测", "circle", "warning", "none", "无检测", "此环境没有线上版本，或还没有检测记录。"],
  ["degraded", "运行异常", "alert", "danger", "domain_monitor", "域名监测", "检测发现问题：域名所有权证明已过期。线上版本未被自动撤下。"],
  ["unknown", "状况未知", "help", "warning", "none", "无检测", "暂时无法判断运行状况，请稍后刷新。"],
] as const)("C3 independent health %s, source and metadata", (status, label, icon, tone, source, text, copy) => {
  const html = cards({ status: "live", measuredHealth: {
    status, source, generationChecked: 0, checkedAt: "2026-12-20T10:00:00Z",
    freshUntil: "2026-12-20T10:05:00.000Z", detailCode: "DOMAIN_PROOF_EXPIRED",
  } }).split("正式环境")[1].split(">运行状况<")[1];
  expectChip(html, label, icon, tone);
  expect(html).toContain(copy);
  expect(html).toContain(text);
  expect(html).toContain("2026-12-20 10:05:00 协调世界时");
  expect(html).toContain("检测代次</dt><dd>0</dd>");
  expect(html).not.toMatch(/DOMAIN_PROOF|已上线|\{detail\}|\{checkedAt\}/);
  if (status !== "healthy") expect(html).not.toContain("正常");
});

it("C4 suppresses diagnostics, unmatched releases, malformed dates and missing metadata", () => {
  const unsafe = "HTTP 503 raw message private stack internal-id";
  const html = cards({ status: "degraded", currentReleaseId: unsafe, activeDomainBindingId: unsafe,
    measuredHealth: { ...env.measuredHealth, status: "degraded", checkedAt: unsafe, detailCode: unsafe } });
  expect(html).toContain("请稍后刷新");
  expect(html).toContain("检测时间</dt><dd>—</dd>");
  expect(html).not.toMatch(/HTTP|503|raw message|private|stack|internal-id|v42|null|undefined/);
  expect(cards({ measuredHealth: { ...env.measuredHealth, status: "healthy" } })).toContain("最近一次检测正常。");
});

it("C5 applies the desktop grid and stacks at 390px without storage or raw colors", async () => {
  const fsModule = "node:fs";
  const { readFileSync } = await import(/* @vite-ignore */ fsModule);
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../HostedPublishingPanel.tsx", import.meta.url), "utf8");
  expect(cards()).toContain('class="hosted-environments"');
  expect(css).toMatch(/\.hosted-environments\s*\{[^}]*display: grid;[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  expect(css).toMatch(/@media \(max-width: 720px\)\s*\{\s*\.hosted-environments\s*\{\s*grid-template-columns: minmax\(0, 1fr\)/);
  expect(css).toMatch(/\.hosted-environment\s*\{[^}]*min-width: 0;[^}]*overflow-wrap: anywhere/);
  expect(panel).not.toMatch(/localStorage|sessionStorage|indexedDB|#[\da-f]{3,8}\b|\.message|\.stack/i);
});

it("C6 keeps live preview private and omits unresolved release numbers", () => {
  const html = renderToStaticMarkup(createElement(HostedPublishingPanel, {
    environments: [{ ...env, status: "live" }, { ...production, status: "live" }],
  }));
  expect(html).toContain("私密预览");
  expect(html).toContain("只用于审核前查看，不对公众开放。");
  expect(html).not.toMatch(/对外提供|private-release|v\d|\{version\}/);
});

import { inspectionSetup } from "../HostedPublishingPanel";

const release = {
  id: "r", releaseNumber: 8, version: 3, kind: "standard", status: "approved", jobId: "j",
  baseReleaseId: "base", baseGeneration: 1, sourceWorkspaceRevision: 1, sourceSiteRevision: 1,
  canonicalHost: "shop.example", canonicalDomainEnvironment: "production", canonicalDomainBindingId: "binding",
  previewOnlyHost: false, approvedDomainBindingId: "binding", approvedDomainGeneration: 1,
  approvedPolicyVersion: "m3-r8", bundleKey: "aa".repeat(32), contentManifestSha256: "bb".repeat(32),
  createdBy: "hidden-user", approvedBy: "hidden-user", submittedBy: null, rejectedBy: null, publishedBy: null,
  checks: [{ jobId: "j", attempt: 1, checkName: "release_attempt", checkStage: "stage", passed: false,
    detailCode: "RELEASE_CHECK_FAILED" }],
  preflight: { omissions: ["hidden-product"], warnings: ["EMPTY_CATALOG"], blockingCodes: ["RELEASE_MEDIA_MISSING"] },
  diffSummary: { added: 1, modified: 0, removed: 1, unchanged: 0 },
};
const approved = { ...release, approvalDigest: "ab".repeat(32) };
const delta = {
  baseReleaseId: "base", ...release.preflight,
  items: [{ itemKind: "product", stableItemId: "hidden-product", changeType: "removed", outputPath: null, ordinal: 0 }],
  nextCursor: "MA",
};
const queued = { ...job, targetId: "r", jobId: "j", status: "queued" };
const livePair: [CardEnvironment, CardEnvironment] = [
  { ...production, status: "live", currentReleaseId: "other" },
  { ...env, status: "live", currentReleaseId: "other" },
];

type Snapshot = Parameters<Parameters<typeof inspectionSetup>[3]>[0];
function inspector(pair = livePair, source?: ReviewProvider, invalidate?: () => void) {
  const guard = new CloudRequestGuard(session);
  const fence = new SiteRequestFence(guard, scope);
  const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("private stack"));
  const update = vi.fn<(value: Snapshot) => void>();
  const actions = inspectionSetup(session, scope.siteId, pair, update, fence, fetcher, source, invalidate);
  function reply(...values: unknown[]) {
    for (const value of values) fetcher.mockImplementationOnce(async () => Response.json(value));
  }
  const view = () => update.mock.calls.at(-1)![0];
  return { pair, ...actions, guard, fence, fetcher, update, reply, view };
}

it("I1 pages once per cursor and resolves a shared off-page version without caching detail", async () => {
  const h = inspector();
  h.reply({ releases: [release], nextCursor: "Mg" }, { ...approved, id: "other", releaseNumber: 2 },
    { releases: [{ ...release, id: "other", releaseNumber: 2 }], nextCursor: null });
  await Promise.all([h.more(), h.more()]);
  expect(h.view().current).toEqual([{ id: "other", releaseNumber: 2, canonicalHost: release.canonicalHost,
    previewOnlyHost: false, bundleKey: release.bundleKey, contentManifestSha256: release.contentManifestSha256 }]);
  expect(JSON.stringify(h.view())).not.toContain(approved.approvalDigest);
  await h.more();
  await h.more();
  expect(h.fetcher).toHaveBeenCalledTimes(3);
  expect(String(h.fetcher.mock.calls[2][0])).toContain("cursor=Mg");
  expect(h.view().rows).toHaveLength(2);
});

it.each(["failed", "succeeded", "dead_letter"])("I2 polls sequentially through running to %s", async status => {
  vi.useFakeTimers();
  const h = inspector();
  h.reply(delta, approved, queued, { ...queued, status: "running" },
    { ...queued, status, safeErrorCode: "RELEASE_CHECK_FAILED" });
  await h.open("r");
  expect(h.view().drawer?.jobBusy).toBe(true);
  await vi.advanceTimersByTimeAsync(2000);
  expect(h.view().drawer?.job?.status).toBe("running");
  await vi.advanceTimersByTimeAsync(2000);
  expect(h.view().drawer).toMatchObject({ jobBusy: false, job: { status } });
  expect(vi.getTimerCount()).toBe(0);
});

import { HostedReleaseInspection, InspectionView } from "../HostedPublishingPanel";

function inspectHtml(h: ReturnType<typeof inspector>) {
  return renderToStaticMarkup(createElement(InspectionView, {
    environments: h.pair, view: h.view(), actions: h,
    labels: { item: id => id === "hidden-product" ? "商品甲" : undefined, member: () => "成员甲" },
  }));
}

const publishing = { ...release, status: "publishing" };
const published = { ...release, status: "published", version: 4,
  diffSummary: { ...release.diffSummary, added: 7 }, checks: [{ ...release.checks[0], attempt: 2 }] };

async function runningRelease(status: string) {
  vi.useFakeTimers();
  const h = inspector();
  h.reply({ releases: [publishing], nextCursor: null }, { ...release, id: "other", releaseNumber: 4 },
    delta, publishing, queued, { ...queued, status: "running" }, { ...queued, status });
  await h.more();
  await h.open("r");
  await vi.advanceTimersByTimeAsync(2000);
  expect(h.view().drawer?.job?.status).toBe("running");
  return h;
}

function expectSummaries(html: string, label: string, busy: boolean, added: number) {
  const history = html.split('aria-label="发布历史"')[1].split("</article>")[0];
  const detail = html.split('aria-label="版本信息"')[1].split("</section>")[0];
  for (const summary of [history, detail]) {
    expect(summary).toContain('class="hosted-summary" aria-busy="' + busy + '"');
    expect(summary).toContain(label);
    expect(summary).toContain("新增 " + added);
  }
}

it.each([
  ["succeeded", "已完成", "published", "已发布"],
  ["failed", "发布失败", "failed", "发布失败"],
  ["dead_letter", "重试已耗尽", "failed", "发布失败"],
  ["succeeded", "已完成", "approved", "已批准"],
])("I2a reconciles %s from authoritative %s job detail (%s)", async (status, jobLabel, result, label) => {
  const h = await runningRelease(status);
  const before = inspectHtml(h);
  expectSummaries(before, "发布中", true, 1);
  expect(before).toContain('aria-label="发布任务" aria-busy="true"');
  const row = { ...published, status: result };
  const detail = result === "approved" ? { ...row, approvalDigest: approved.approvalDigest } : row;
  h.reply(detail);
  await vi.advanceTimersByTimeAsync(2000);
  const html = inspectHtml(h);
  expectSummaries(html, label, false, 7);
  expect(html.split('aria-label="发布任务" aria-busy="false"')[1].split("</section>")[0]).toContain(jobLabel);
  expect(html.split("发布历史")[0]).toBe(before.split("发布历史")[0]);
  expect(html).toContain("私密预览 v4");
  expect(html).toContain("线上版本 v4");
  expect(h.view().rows).toStrictEqual([row]);
  expect(h.view().drawer).toMatchObject({ detail, jobBusy: false, job: { status } });
  for (const [view] of h.update.mock.calls) {
    expect(view.rows[0]?.version === 4).toBe(view.drawer?.detail?.version === 4);
    if (view.rows.length) expect(view.rows[0]).not.toHaveProperty("approvalDigest");
  }
  expect(h.fetcher.mock.calls[7][0]).toEqual(h.fetcher.mock.calls[3][0]);
  expect(vi.getTimerCount()).toBe(0);
  await vi.advanceTimersByTimeAsync(6000);
  expect(h.fetcher).toHaveBeenCalledTimes(8);
});

it.each(["network", "wrong id"])("I2b retries only stale detail after %s", async failure => {
  const h = await runningRelease("succeeded");
  if (failure === "wrong id") h.reply({ ...published, id: "wrong-id" });
  await vi.advanceTimersByTimeAsync(2000);
  const html = inspectHtml(h);
  expect(html).toContain('role="alert">版本信息可能已过期');
  expect(html).toContain('<button type="button" aria-busy="false">刷新状态</button>');
  expect(html).not.toMatch(/private stack|wrong-id|hidden-|RELEASE_CHECK_FAILED/);
  expectSummaries(html, "上次状态", false, 1);
  expect(h.view().rows).toEqual([publishing]);
  expect(h.view().drawer).toMatchObject({ detail: publishing, jobBusy: false, job: { status: "succeeded" } });
  expect(vi.getTimerCount()).toBe(0);
  h.reply(published);
  const retry = h.retry();
  expect(inspectHtml(h)).toContain('disabled="" aria-busy="true">刷新状态');
  await Promise.all([retry, h.retry()]);
  expectSummaries(inspectHtml(h), "已发布", false, 7);
  expect(inspectHtml(h)).not.toContain("可能已过期");
  expect(h.view().drawer?.diff).toEqual(delta);
  expect(h.fetcher.mock.calls[8][0]).toEqual(h.fetcher.mock.calls[3][0]);
  expect(h.fetcher).toHaveBeenCalledTimes(9);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["close", "switch", "site", "tenant", "account", "logout", "token", "unmount"])(
  "I2c ignores late terminal detail after %s", async change => {
    for (const fail of [false, true]) {
      const h = await runningRelease("failed");
      let finish!: () => void;
      h.fetcher.mockImplementationOnce(() => new Promise<Response>(resolve => {
        finish = () => resolve(Response.json(fail ? {} : published));
      }));
      await vi.advanceTimersByTimeAsync(2000);
      const signal = h.fetcher.mock.calls[7][1]?.signal;
      if (change === "close") h.close();
      else if (change === "switch") {
        h.reply(delta, { ...release, id: "second", jobId: null });
        await h.open("second");
      } else if (change === "unmount") h.cancel();
      else if (change === "logout") h.guard.noteSession(null);
      else if (change === "token") h.guard.noteSession({ ...session, token: "replacement" });
      else {
        h.fence.noteScope({ ...scope, [change + "Id"]: "changed" });
        h.fence.noteScope(scope);
      }
      if (["close", "switch", "unmount"].includes(change)) expect(signal?.aborted).toBe(true);
      const count = h.update.mock.calls.length;
      finish();
      await vi.advanceTimersByTimeAsync(6000);
      expect(h.update).toHaveBeenCalledTimes(count);
      expect(h.view().rows).toEqual([publishing]);
      expect(h.fetcher).toHaveBeenCalledTimes(change === "switch" ? 10 : 8);
      expect(vi.getTimerCount()).toBe(0);
      h.cancel();
      vi.useRealTimers();
    }
  },
);

it("I3 renders release and detail, approved digest, checks and localized paged diff", async () => {
  const h = inspector();
  h.reply({ releases: [release], nextCursor: null }, { ...release, id: "other", releaseNumber: 4 },
    delta, approved, { ...queued, status: "failed", safeErrorCode: "RELEASE_CHECK_FAILED" });
  const list = h.more();
  expect(inspectHtml(h)).toContain('aria-busy="true"');
  await list;
  const html = inspectHtml(h);
  expect(html.match(/v4/g)?.length).toBeGreaterThanOrEqual(2);
  expect(html).toContain("查看详情 v8");
  expect(html).not.toContain(approved.approvalDigest);
  const opening = h.open("r");
  expect(inspectHtml(h)).toContain("正在加载版本详情");
  await opening;
  const drawer = inspectHtml(h).replace(/&quot;/g, '"');
  for (const label of ["<dialog", 'aria-modal="true"', "已批准", "常规版本", "成员甲", "准备", "未通过",
    "shop.example", approved.approvalDigest, "商品甲", "移除 · —", "未加载的版本", "阻止发布的问题（1）",
    "查看修复方法", "没有商品", "加载更多", formatHostedError("RELEASE_CHECK_FAILED")]) expect(drawer).toContain(label);
  expect(drawer).not.toMatch(/hidden-|private stack|EMPTY_CATALOG|RELEASE_MEDIA_MISSING|RELEASE_CHECK_FAILED/);
  h.reply({ ...delta, nextCursor: null, items: [{ ...delta.items[0], changeType: "added", ordinal: 1, outputPath: "/p" }] });
  await Promise.all([h.changes(), h.changes()]);
  await h.changes();
  expect(String(h.fetcher.mock.calls.at(-1)?.[0])).toContain("cursor=MA");
  expect(h.fetcher).toHaveBeenCalledTimes(6);
  expect(h.view().drawer?.diff?.items).toHaveLength(2);
  expect(inspectHtml(h)).toContain("新增 · /p");
  expect(inspectHtml(h)).not.toContain("加载更多");
  h.close();
  expect(inspectHtml(h)).not.toContain(approved.approvalDigest);
});

it("I4 renders empty pages, missing digest and no checks without inventing values", async () => {
  const h = inspector([env, { ...production, currentReleaseId: null }]);
  h.reply({ releases: [], nextCursor: null },
    { items: [], omissions: [], warnings: [], blockingCodes: [], baseReleaseId: null, nextCursor: null },
    { ...release, jobId: null, checks: [] });
  await h.more();
  await h.open("r");
  const html = inspectHtml(h);
  for (const label of ["暂无发布版本", "暂无检查记录", "没有差异", "没有阻止发布的问题。", "所有内容都已包含。", "没有需要留意的事项。"]) {
    expect(html).toContain(label);
  }
  expect(html).not.toMatch(/批准摘要|加载更多|正在加载/);
  expect(h.fetcher).toHaveBeenCalledTimes(3);
});

it("I5 rejects list and non-approved digests and localizes read failures", async () => {
  const h = inspector([env, { ...production, currentReleaseId: null }]);
  h.reply({ releases: [approved], nextCursor: null }, {}, { ...approved, status: "published" });
  await h.more();
  await h.open("r");
  expect(h.view().error).toBe(HOSTED_FALLBACK_ERROR_COPY);
  expect(h.view().drawer).toMatchObject({ detailError: HOSTED_FALLBACK_ERROR_COPY, diffError: HOSTED_FALLBACK_ERROR_COPY });
  expect(inspectHtml(h)).not.toContain(approved.approvalDigest);
  expect(inspectHtml(h)).toContain("重新加载");
});

it("I6 resolves separate missing IDs independently and preserves health after one lookup fails", async () => {
  const h = inspector([livePair[0], { ...livePair[1], currentReleaseId: "second" }]);
  h.reply({ releases: [], nextCursor: null }, { ...release, id: "other", releaseNumber: 3 });
  await h.more();
  expect(h.fetcher).toHaveBeenCalledTimes(3);
  expect(h.view().current).toEqual([{ id: "other", releaseNumber: 3, canonicalHost: release.canonicalHost,
    previewOnlyHost: false, bundleKey: release.bundleKey, contentManifestSha256: release.contentManifestSha256 }]);
  expect(h.view().lookupError).toBe(HOSTED_FALLBACK_ERROR_COPY);
  expect(inspectHtml(h)).toContain("尚未检测");
  expect(inspectHtml(h)).not.toContain("private stack");
});

it.each(["site", "tenant", "account", "logout", "token", "unmount"])(
  "I7 %s discards late successes and failures across every request", async change => {
    for (const request of ["list", "lookup", "detail", "diff", "job"]) {
      for (const fail of [false, true]) {
        const h = inspector();
        const page = { releases: [release], nextCursor: null };
        if (request === "lookup") h.reply(page);
        if (request === "job") h.reply(delta, approved);
        if (request === "detail") h.reply(delta);
        let finish!: () => void;
        h.fetcher.mockImplementationOnce(() => new Promise<Response>(resolve => {
          const data = request === "job" ? queued : request === "diff" ? delta : request === "list" ? page
            : request === "lookup" ? { ...approved, id: "other" } : approved;
          finish = () => resolve(fail ? Response.json({ error: { code: "PERMISSION_DENIED", message: "raw" } },
            { status: 401 }) : Response.json(data));
        }));
        if (request === "diff") h.reply({ ...release, jobId: null });
        const pending = request === "list" || request === "lookup" ? h.more() : h.open("r");
        vi.useFakeTimers();
        await vi.advanceTimersByTimeAsync(0);
        expect(finish).toBeTypeOf("function");
        const count = h.update.mock.calls.length;
        if (change === "unmount") h.cancel();
        else if (change === "logout") h.guard.noteSession(null);
        else if (change === "token") h.guard.noteSession({ ...session, token: "replacement" });
        else {
          h.fence.noteScope({ ...scope, [change + "Id"]: "changed" });
          h.fence.noteScope(scope);
        }
        finish();
        await pending;
        expect(h.update).toHaveBeenCalledTimes(count);
        expect(vi.getTimerCount()).toBe(0);
        h.cancel();
        expect(h.fetcher.mock.calls.every(([, options]) => options?.signal?.aborted)).toBe(true);
        vi.useRealTimers();
      }
    }
  },
);

it.each(["close", "cancel"] as const)("I8 %s clears pending timer and aborts selected reads", async action => {
  vi.useFakeTimers();
  const h = inspector();
  h.reply(delta, approved, queued);
  await h.open("r");
  expect(vi.getTimerCount()).toBe(1);
  expect(inspectHtml(h)).toContain('aria-label="发布任务" aria-busy="true"');
  h[action]();
  expect(vi.getTimerCount()).toBe(0);
  expect(h.fetcher.mock.calls.every(([, options]) => options?.signal?.aborted)).toBe(true);
});

it("I9 closes and reopens without accepting old detail or polling the wrong job", async () => {
  const h = inspector();
  let finish!: (value: Response) => void;
  h.reply(delta);
  h.fetcher.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
  const stale = h.open("r");
  h.close();
  h.reply(delta, { ...release, id: "second" }, queued);
  await h.open("second");
  finish(Response.json(approved));
  await stale;
  expect(h.view().drawer?.detail?.id).toBe("second");
  expect(h.view().drawer?.jobError).toBe(HOSTED_FALLBACK_ERROR_COPY);
  expect(inspectHtml(h)).not.toContain(approved.approvalDigest);
});

it("I10 hides logged-out content and checks native dialog, focus and target rules", async () => {
  expect(renderToStaticMarkup(createElement(HostedReleaseInspection, {
    session: null, siteId: "site", environments: livePair,
  }))).toBe("");
  const fsModule = "node:fs";
  const { readFileSync } = await import(/* @vite-ignore */ fsModule);
  const panel = readFileSync(new URL("../HostedPublishingPanel.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8").split(".hosted-inspection {")[1];
  expect(panel).toMatch(/dialog\.showModal\(\)[\s\S]*opener\.focus\(\)[\s\S]*onCancel=[\s\S]*actions\.close\(\)/);
  expect(css).toContain("min-height: 44px");
  expect(css).toContain("outline: 2px solid var(--indigo)");
  expect(css).toContain("prefers-reduced-motion: reduce");
});

it.each([null, "PRIVATE_UNKNOWN"])("I11 safely describes failed job code %s", async safeErrorCode => {
  const h = inspector();
  h.reply(delta, { ...release, checks: [] }, { ...queued, status: "dead_letter", safeErrorCode });
  await h.open("r");
  expect(inspectHtml(h)).toContain(HOSTED_FALLBACK_ERROR_COPY);
  expect(inspectHtml(h)).not.toContain("PRIVATE_UNKNOWN");
});

it("I12 retries list without repeating successful current lookups and retries diff at the same cursor", async () => {
  const h = inspector();
  h.reply({}, { ...release, id: "other" }, { releases: [release], nextCursor: null },
    delta, { ...release, jobId: null }, {}, { ...delta, items: [], nextCursor: null });
  await h.more();
  expect(h.view().error).toBeTruthy();
  await h.more();
  expect(h.view().error).toBeUndefined();
  expect(h.view().current).toHaveLength(1);
  await h.open("r");
  await h.changes();
  expect(h.view().drawer?.diffError).toBeTruthy();
  await h.changes();
  expect(h.view().drawer?.diffError).toBeUndefined();
  expect(h.view().drawer?.diff?.items).toHaveLength(1);
  expect(h.fetcher.mock.calls[5][0]).toEqual(h.fetcher.mock.calls[6][0]);
});

it("I13 suppresses timer work after logout before React cleanup", async () => {
  vi.useFakeTimers();
  const h = inspector();
  h.reply(delta, approved, queued);
  await h.open("r");
  h.guard.noteSession(null);
  const count = h.update.mock.calls.length;
  await vi.advanceTimersByTimeAsync(4000);
  expect(h.update).toHaveBeenCalledTimes(count);
  expect(vi.getTimerCount()).toBe(0);
  expect(h.fetcher).toHaveBeenCalledTimes(3);
});

it("I14 checks AA contrast against the actual six WS1 badge palettes", async () => {
  const fsModule = "node:fs";
  const { readFileSync } = await import(/* @vite-ignore */ fsModule);
  const css: string = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  function luminance(token: string) {
    const hex = css.match(new RegExp("--" + token + ": #([a-f0-9]{6});"))![1];
    const [r, g, b] = hex.match(/../g)!.map(channel => {
      const value = parseInt(channel, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  for (const ink of ["ink-900", "ink-600", "red-ink", "indigo-deep"]) {
    expect((luminance("surface") + 0.05) / (luminance(ink) + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
  expect((luminance("indigo-soft") + 0.05) / (luminance("indigo-deep") + 0.05)).toBeGreaterThanOrEqual(4.5);
  for (const tone of ["blue", "purple", "teal", "amber", "red", "neutral"]) {
    const ink = luminance(tone === "neutral" ? "ink-600" : tone + "-ink");
    const soft = luminance(tone === "neutral" ? "ink-100" : tone + "-soft");
    expect((soft + 0.05) / (ink + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});

import { captureSetup, CaptureView } from "../HostedPublishingPanel";

const saved = { expectedWorkspaceRevision: 11, expectedSiteRevision: 7 };
const nextSaved = { expectedWorkspaceRevision: 12, expectedSiteRevision: 8 };
const previewReady = { ...env, primaryHostname: "preview.example.org", primaryProofReady: true };
const prod = { ...production, currentReleaseId: null, generation: 8 };
const bothReady: [CardEnvironment, CardEnvironment] = [
  { ...prod, primaryHostname: "shop.example.org", primaryProofReady: true }, previewReady,
];
const captured = {
  id: "r", releaseNumber: 9, version: 1, baseReleaseId: null, baseGeneration: 8,
  canonicalHost: previewReady.primaryHostname, canonicalDomainEnvironment: "preview",
  canonicalDomainBindingId: "preview-binding", previewOnlyHost: true, bundleKey: release.bundleKey,
  contentManifestSha256: release.contentManifestSha256, preflight: release.preflight, diffSummary: release.diffSummary,
};
const targeted = { ...captured, canonicalHost: "shop.example.org", canonicalDomainBindingId: "prod-binding",
  canonicalDomainEnvironment: "production", previewOnlyHost: false };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function captureHarness(dirty = true, pair: [CardEnvironment, CardEnvironment] = [previewReady, prod]) {
  const guard = new CloudRequestGuard(session);
  const fence = new SiteRequestFence(guard, scope);
  const update = vi.fn<Parameters<typeof captureSetup>[1]>();
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(captured, { status: 201 }));
  const save = vi.fn<(signal: AbortSignal) => Promise<typeof saved | false>>().mockResolvedValue(nextSaved);
  const discard = vi.fn<(signal: AbortSignal) => Promise<boolean>>().mockResolvedValue(true);
  const setup = captureSetup(scope.siteId, update, fence, fetcher);
  const workspace: Parameters<typeof setup.run>[1] = { dirty, saved, save, discard };
  const run = (choice: "start" | "save" | "discard" | "accept") => setup.run(choice, workspace, pair, session);
  const state = () => update.mock.calls.at(-1)?.[0] ?? { modal: false, busy: false };
  const html = () => renderToStaticMarkup(createElement(CaptureView, {
    environments: pair, actions: { run, close: setup.close }, state: state(),
  }));
  return { ...setup, run, state, html, guard, fence, update, fetcher, save, discard, workspace };
}

it.each(["start", "save", "discard"] as const)("G1 %s captures once with the correct revisions", async choice => {
  const h = captureHarness(choice !== "start");
  const gate = deferred<void>();
  h.save.mockImplementationOnce(async () => { await gate.promise; return nextSaved; });
  h.discard.mockImplementationOnce(async () => { await gate.promise; return true; });
  if (choice !== "start") await h.run("start");
  const pending = h.run(choice);
  expect(h.state().busy).toBe(true);
  if (choice === "start") {
    expect(h.html()).not.toContain("<dialog");
    expect(h.fetcher).toHaveBeenCalledTimes(1);
  } else {
    expect(h.fetcher).not.toHaveBeenCalled();
    expect(h.html()).toMatch(/<dialog[^>]+aria-busy="true".*disabled=""[^>]*>保存并创建.*disabled=""[^>]*>放弃更改并创建/);
  }
  await h.run(choice);
  gate.resolve();
  await pending;
  expect(h.save).toHaveBeenCalledTimes(Number(choice === "save"));
  expect(h.discard).toHaveBeenCalledTimes(Number(choice === "discard"));
  expect(h.fetcher).toHaveBeenCalledTimes(1);
  const [url, init] = h.fetcher.mock.calls[0];
  expect(String(url)).toMatch(/\/sites\/site\/hosting\/releases$/);
  expect(init?.method).toBe("POST");
  expect(JSON.parse(String(init?.body))).toEqual({
    ...(choice === "save" ? nextSaved : saved), expectedBaseGeneration: 8, expectedBaseReleaseId: null, assetUploadIds: [],
  });
  expect(h.state()).toEqual({ modal: false, busy: false, result: { releaseNumber: 9, previewOnlyHost: true } });
  expectChip(h.html(), "仅限预览域名", "alert", "warning");
  expect(h.html()).toContain("可以暂存到预览环境查看，但不能提交审核或发布，正式域名就绪后也不会改变");
});

it("G2 cancel and Esc share a non-mutating close with focus return", async () => {
  const h = captureHarness();
  await h.run("start");
  expect(h.html()).toMatch(/<dialog[^>]*aria-modal="true" aria-labelledby="([^"]+)"[^>]*><h3 id="\1">.*>取消<\/button>/);
  for (const [, label] of h.html().matchAll(/<button[^>]*>([^<]+)<\/button>/g)) expect(label.length).toBeLessThanOrEqual(8);
  h.close();
  expect(h.html()).not.toContain("<dialog");
  expect(h.save).not.toHaveBeenCalled();
  expect(h.discard).not.toHaveBeenCalled();
  expect(h.fetcher).not.toHaveBeenCalled();
  const fsModule = "node:fs";
  const { readFileSync } = await import(/* @vite-ignore */ fsModule);
  const modal = readFileSync(new URL("../HostedPublishingPanel.tsx", import.meta.url), "utf8").split("function ReleaseUnsavedModal")[1].split("export function CaptureView")[0];
  expect(modal).toMatch(/dialog\.showModal\(\)[\s\S]*dialog\.close\(\)[\s\S]*opener\?\.isConnected\) opener\.focus\(\)/);
  expect(modal).toMatch(/onCancel=[\s\S]*event\.preventDefault\(\);\s*actions\.close\(\)/);
  expect(modal).toContain("onClick={actions.close}>取消");
  for (const choice of ["save", "discard"]) expect(modal).toContain('onClick={() => actions.run("' + choice + '")}');
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  expect(css).toMatch(/@media \(max-width: 720px\)\s*\{\s*\.capture-actions \{ flex-direction: column/);
});

it.each(["save", "discard"] as const)("G3 %s failure allows retry and hides diagnostics", async choice => {
  for (const reject of [true, false]) {
    const h = captureHarness();
    if (reject) h[choice].mockRejectedValueOnce(new Error("private diagnostic 503"));
    else h[choice].mockResolvedValueOnce(false);
    await h.run("start");
    await h.run(choice);
    expect(h.fetcher).not.toHaveBeenCalled();
    expect(h.state()).toMatchObject({ busy: false, modal: true });
    expect(h.html()).toMatch(/role="alert">([^。<]+。){3}<\/p>.*保存并创建.*放弃更改并创建.*取消/);
    expect(h.html()).not.toMatch(/private diagnostic|503|disabled=/);
    await h.run(choice);
    expect(h.fetcher).toHaveBeenCalledTimes(1);
  }
});

it("G4 discard without a handler uses persisted revisions", async () => {
  const h = captureHarness();
  delete h.workspace.discard;
  await h.run("start");
  await h.run("discard");
  expect(h.save).not.toHaveBeenCalled();
  expect(h.fetcher).toHaveBeenCalledTimes(1);
});

it.each(["close", "siteId", "tenantId", "accountId", "logout", "token", "unmount"])(
  "G5 %s drops stale successes and errors in every capture phase", async change => {
    for (const phase of ["save", "discard", "capture"] as const) {
      for (const fail of [false, true]) {
        const h = captureHarness(phase !== "capture");
        const gate = deferred<void>();
        h.save.mockImplementationOnce(async () => { await gate.promise; return nextSaved; });
        h.discard.mockImplementationOnce(async () => { await gate.promise; return true; });
        h.fetcher.mockImplementationOnce(async () => { await gate.promise; return Response.json(captured, { status: 201 }); });
        if (phase !== "capture") await h.run("start");
        const pending = h.run(phase === "capture" ? "start" : phase);
        const signal = phase === "capture" ? h.fetcher.mock.calls[0][1]?.signal : h[phase].mock.calls[0][0];
        if (change === "close" || change === "unmount") {
          if (change === "close") h.close();
          else h.cancel();
          expect(signal?.aborted).toBe(true);
        } else if (change === "logout" || change === "token") {
          h.guard.noteSession(change === "logout" ? null : { ...session, token: "replacement" });
          h.guard.noteSession(session);
        } else {
          h.fence.noteScope({ ...scope, [change]: "changed" });
          h.fence.noteScope(scope);
        }
        const before = h.update.mock.calls.length;
        if (fail) gate.reject(new Error("private diagnostic"));
        else gate.resolve();
        await pending;
        expect(h.update).toHaveBeenCalledTimes(before);
        expect(h.fetcher).toHaveBeenCalledTimes(Number(phase === "capture"));
      }
    }
  });

it("G6 closed operation cannot overwrite a new capture", async () => {
  const h = captureHarness(false, bothReady);
  const old = deferred<Response>();
  h.fetcher.mockReturnValueOnce(old.promise).mockResolvedValueOnce(Response.json(targeted, { status: 201 }));
  const pending = h.run("start");
  h.close();
  await h.run("start");
  const before = h.update.mock.calls.length;
  old.resolve(Response.json(captured, { status: 201 }));
  await pending;
  expect(h.update).toHaveBeenCalledTimes(before);
  expectChip(h.html(), "正式域名", "globe", "neutral");
  expect(h.html()).not.toMatch(/仅限预览|只能用于预览|已批准|已发布/);
});

it("G7 requires a verified primary preview and explains preview-first capture", async () => {
  for (const preview of [env, { ...previewReady, primaryProofReady: false }, { ...previewReady, primaryHostname: null }]) {
    const h = captureHarness(false, [prod, preview]);
    await h.run("start");
    expect(h.fetcher).not.toHaveBeenCalled();
    expect(h.html()).toMatch(/预览域名尚未就绪.*设为主域名.*disabled=/);
  }
  for (const production of [prod, { ...prod, primaryHostname: "shop.example.org" }]) {
    const h = captureHarness(false, [production, previewReady]);
    expect(h.html()).toMatch(/不需要正式域名.*只能用于预览，之后也不能提交审核或发布.*创建新版本.*通过预览验证/);
    await h.run("start");
    expect(h.fetcher).toHaveBeenCalledTimes(1);
  }
});

it.each([captured, targeted])("G8 retains $canonicalDomainEnvironment target in history and detail after promotion", async result => {
  const h = inspector(bothReady);
  const draft = { ...release, ...result, status: "draft", jobId: null, approvedBy: null, approvedDomainBindingId: null,
    approvedDomainGeneration: null, approvedPolicyVersion: null, checks: [] };
  h.reply({ releases: [draft], nextCursor: null }, { ...delta, baseReleaseId: null }, draft);
  await h.more();
  await h.open("r");
  const html = inspectHtml(h);
  expect(html.match(/可以暂存到预览环境查看，但不能提交审核或发布，正式域名就绪后也不会改变。正式域名就绪并设为主域名后，请在工作区创建新版本，暂存到预览环境并通过预览验证后再提交审核。/g) ?? []).toHaveLength(result.previewOnlyHost ? 2 : 0);
  expect(html.match(result.previewOnlyHost ? />仅限预览域名</g : />正式域名</g)).toHaveLength(2);
  const tone = result.previewOnlyHost ? "warning" : "neutral";
  expect(html).toContain('<section class="hosted-inspection"');
  for (const region of [html.match(/<article\b.*?<\/article>/s), html.match(/<dialog\b.*?<\/dialog>/s)]) {
    expectChip(region?.[0] ?? "", result.previewOnlyHost ? "仅限预览域名" : "正式域名",
      result.previewOnlyHost ? "alert" : "globe", tone);
  }

  // These scoped selectors outrank global chip classes and tie each other, so later declarations win.
  const fsModule = "node:fs";
  const { readFileSync } = await import(/* @vite-ignore */ fsModule);
  const css: string = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const colors: Record<string, string> = {};
  for (const [, selectors, body] of css.replace(/\/\*.*?\*\//gs, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const matches = selectors.split(",").map(selector => selector.trim());
    if (!matches.includes(".hosted-inspection .status-chip") && !matches.includes(".hosted-inspection .status-" + tone)) continue;
    for (const [, property, value] of body.matchAll(/(?:^|;)\s*(color|background|border|border-color):\s*([^;]+)/g)) {
      colors[property === "border" ? "border-color" : property] = value.trim().replace(/^1px solid /, "");
    }
  }
  expect(colors).toEqual(result.previewOnlyHost
    ? { color: "var(--amber-ink)", background: "var(--amber-soft)", "border-color": "var(--amber-border)" }
    : { color: "var(--ink-600)", background: "var(--ink-100)", "border-color": "var(--line-strong)" });
});

it.each(["PREVIEW_DOMAIN_NOT_READY", "PRODUCTION_DOMAIN_NOT_READY"])("G9 localizes %s on capture", async code => {
  const h = captureHarness(false);
  h.fetcher.mockResolvedValueOnce(Response.json({ error: { code, message: "private diagnostic" } }, { status: 422 }));
  await h.run("start");
  expect(h.state().error).toBe(formatHostedError(code));
  expect(h.html()).not.toMatch(/private diagnostic|422/);
});

import { siteScopeKey } from "./cloudRequestGuard";

const images = [
  { productId: "p1", mediaRefId: "m1", file: new File(["a"], "<a>.png", { type: "image/png" }) },
  { productId: "p2", mediaRefId: "m2", file: new File(["b"], "b.webp", { type: "image/webp" }) },
];
const hashes = [
  "ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb",
  "3e23e8160039594a33894f6564e1b1348bbd7a0088d42c4acb73eeaed59c009d",
];
const media = { scopeKey: siteScopeKey(scope), siteName: "<商店>", images };
const acceptedUpload = (n: number) => ({ jobId: "j" + n, targetId: "u" + n, statusPath: "ignored" });
const uploadJob = (n: number) => ({ ...job, jobId: "j" + n, targetId: "u" + n, status: "succeeded" });
function uploadAsset(n: number, validationState = "verified") {
  const { productId, mediaRefId, file } = images[n - 1];
  return { productId, mediaRefId, inputSha256: hashes[n - 1], validationState,
    ...validationState === "verified"
      ? { sanitizedSha256: "cd".repeat(32), measuredMime: file.type, width: 1, height: 2, bytes: 3 }
      : { sanitizedSha256: null, measuredMime: null, width: null, height: null, bytes: null } };
}
function mediaHarness(dirty = false) {
  const h = captureHarness(dirty);
  h.workspace.saved = { ...saved, media };
  const reply = (value: unknown, status = 200) => h.fetcher.mockResolvedValueOnce(Response.json(value, { status }));
  const success = (n: number) => {
    reply(acceptedUpload(n), 202);
    reply(uploadJob(n));
    reply(uploadAsset(n));
  };
  return { ...h, reply, success };
}

it("M1-M2/M5 renders scoped consent, cancels without bytes or reference changes", async () => {
  const h = mediaHarness();
  await h.run("accept");
  await h.run("start");
  const html = h.html();
  expect(html).toMatch(/<dialog[^>]*aria-modal="true" aria-labelledby="([^"]+)" aria-busy="false"><h3 id="\1">上传图片用于托管发布？/);
  for (const line of [
    "发布到预览或正式环境时，此站点商品中的图片需要上传到 Studio 托管存储，供访客查看。只有本站点会使用这些图片。",
    "Studio 托管存储中仅属于站点 &lt;商店&gt; 的存储区，原始文件不公开。",
    "2 张图片，合计 2 B：&lt;a&gt;.png、b.webp。", "上传限制", "每张图片不超过 5 MiB", "每个商品最多 5 张",
    "每个发布版本合计不超过 100 MiB", "每个租户合计不超过 1 GiB",
    "图片会随引用它们的发布版本一起保留：90 天内的发布版本、最近 10 个已发布版本和你固定的版本都会保留其图片。当前版本不会自动删除已上传的图片。",
    "本次同意只适用于站点 &lt;商店&gt;，共 2 张图片，合计 2 B。", "上传后，图片仍不包含在 JSON 备份中。", "同意并上传", "暂不上传",
  ]) expect(html).toContain(line);
  await h.run("discard");
  h.close();
  await h.run("accept");
  expect(h.html()).toContain("暂不上传不等于移除图片引用。商品仍引用的图片未上传时，无法创建版本，并显示阻止项 RELEASE_MEDIA_MISSING。如不需要这些图片，请在工作区从商品中移除它们。");
  expect(h.workspace.saved.media?.images.map(i => i.mediaRefId)).toEqual(["m1", "m2"]);
  expect(h.discard).not.toHaveBeenCalled();
  expect(h.fetcher).not.toHaveBeenCalled();
});

it.each(["save", "discard"] as const)("M3/M6/M9/M12 %s before consent and complete verified capture", async choice => {
  const access = vi.fn(() => { throw new Error(); });
  for (const key of ["localStorage", "sessionStorage", "indexedDB"]) vi.stubGlobal(key, new Proxy({}, { get: access }));
  const h = mediaHarness(true);
  const gate = deferred<void>();
  h.save.mockImplementationOnce(async () => { await gate.promise; return { ...nextSaved, media }; });
  h.discard.mockImplementationOnce(async () => { await gate.promise; return true; });
  h.success(1);
  h.success(2);
  await h.run("start");
  const saving = h.run(choice);
  await h.run("accept");
  expect(h.html()).not.toContain("同意并上传");
  gate.resolve();
  await saving;
  expect(h.html().match(/<dialog/g)).toHaveLength(1);
  expect(h.html()).not.toContain("保存并创建");
  expect(h.fetcher).not.toHaveBeenCalled();
  const sending = h.run("accept");
  expect(h.html()).toMatch(/<dialog[^>]*aria-busy="true".*disabled="">同意并上传/);
  await h.run("accept");
  await sending;
  const calls = h.fetcher.mock.calls;
  expect(calls.map(([url]) => String(url).split("/site/hosting/").pop())).toEqual([
    "assets", "jobs/j1", "assets/u1", "assets", "jobs/j2", "assets/u2", "releases",
  ]);
  const revisions = choice === "save" ? nextSaved : saved;
  const keys = new Set<string | null>();
  images.forEach(({ productId, mediaRefId, file }, i) => {
    const init = calls[i * 3][1]!;
    expect(init.method).toBe("POST");
    expect(init.body).toBe(file);
    const headers = new Headers(init.headers);
    expect(headers.get("Content-Type")).toBe(file.type);
    expect(headers.get("Idempotency-Key")).toMatch(/^hosting:.+/);
    keys.add(headers.get("Idempotency-Key"));
    expect(JSON.parse(headers.get("X-Asset-Metadata")!)).toEqual({
      productId, mediaRefId, inputSha256: hashes[i], consentConfirmed: true, sourceRevision: revisions.expectedSiteRevision,
    });
  });
  expect(keys.size).toBe(2);
  expect(JSON.parse(String(calls[6][1]?.body))).toEqual({ ...revisions, expectedBaseGeneration: 8,
    expectedBaseReleaseId: null, assetUploadIds: ["u1", "u2"] });
  expect(h.html()).toContain("已创建版本 v9");
  expect(access).not.toHaveBeenCalled();
});

it.each(["jobId", "targetId", "failed", "dead_letter", "rejected", "abandoned", "digest", "ref", "product", "duplicate", "200"])(
  "M7-M8 fails closed on %s after a verified first upload", async reason => {
    const h = mediaHarness();
    h.success(1);
    h.reply(acceptedUpload(reason === "duplicate" ? 1 : 2), reason === "200" ? 200 : 202);
    h.reply({ ...uploadJob(2), safeErrorCode: "private diagnostic",
      ...(["jobId", "targetId"].includes(reason) && { [reason]: "wrong" }),
      ...(["failed", "dead_letter"].includes(reason) && { status: reason }) });
    h.reply({ ...uploadAsset(2, ["rejected", "abandoned"].includes(reason) ? reason : "verified"),
      ...(reason === "digest" && { inputSha256: hashes[0] }), ...(reason === "ref" && { mediaRefId: "m1" }),
      ...(reason === "product" && { productId: "p1" }) });
    await h.run("start");
    await h.run("accept");
    expect(h.html()).toContain('role="alert"');
    expect(h.html()).not.toMatch(/private diagnostic|trace|已创建版本/);
    expect(h.fetcher.mock.calls.some(([url]) => String(url).endsWith("/releases"))).toBe(false);
  });

it.each(["ASSET_NOT_FOUND", "PAYLOAD_TOO_LARGE", "VERSION_CONFLICT", "RELEASE_MEDIA_MISSING", "unknown"])(
  "M10 localizes upload error %s", async code => {
    const h = mediaHarness();
    h.reply({ error: { code, message: "private diagnostic" } }, 422);
    await h.run("start");
    await h.run("accept");
    expect(h.state().error).toBe(formatHostedError(code));
    expect(h.html()).not.toContain("private diagnostic");
    expect(h.fetcher).toHaveBeenCalledTimes(1);
  });

it.each(["close", "unmount", "logout", "token", "siteId", "accountId", "tenantId", "revision", "batch", "fence"])(
  "M4/M11 %s aborts every media phase and ignores late completions", async change => {
    vi.useFakeTimers();
    for (const phase of ["upload", "job", "asset", "capture"]) {
      const h = mediaHarness();
      if (phase === "capture") { h.success(1); h.success(2); }
      else if (phase !== "upload") {
        h.reply(acceptedUpload(1), 202);
        if (phase === "asset") h.reply(uploadJob(1));
      }
      const gate = deferred<Response>();
      const started = deferred<void>();
      h.fetcher.mockImplementationOnce(() => { started.resolve(); return gate.promise; });
      await h.run("start");
      const task = h.run("accept");
      await started.promise;
      const count = h.fetcher.mock.calls.length;
      const signal = h.fetcher.mock.calls.at(-1)![1]!.signal;
      if (change === "close") h.close();
      else if (change === "unmount") h.cancel();
      else if (change === "fence") h.fence.invalidate();
      else if (change === "revision") h.workspace.saved = { ...nextSaved, media };
      else if (change === "batch") h.workspace.saved = { ...saved, media: { ...media, images: images.slice(1) } };
      else if (change === "logout" || change === "token") {
        h.guard.noteSession(change === "logout" ? null : { ...session, token: "other" });
        h.guard.noteSession(session);
      } else {
        h.fence.noteScope({ ...scope, [change]: "other" });
        h.fence.noteScope(scope);
      }
      await vi.advanceTimersByTimeAsync(250);
      expect(signal?.aborted).toBe(true);
      const updates = h.update.mock.calls.length;
      if (phase === "asset") gate.reject(new Error("late"));
      else gate.resolve(phase === "upload" ? Response.json(acceptedUpload(1), { status: 202 })
        : Response.json(phase === "job" ? uploadJob(1) : captured));
      await task;
      expect(h.update).toHaveBeenCalledTimes(updates);
      expect(h.fetcher).toHaveBeenCalledTimes(count);
      expect(vi.getTimerCount()).toBe(0);
    }
  });

it.each(["reserved", "quarantined", "verified"])("M8/M11 %s alone cannot complete polling", async validation => {
  vi.useFakeTimers();
  const h = mediaHarness();
  h.reply(acceptedUpload(1), 202);
  h.reply({ ...uploadJob(1), status: validation === "verified" ? "running" : "succeeded" });
  const read = deferred<void>();
  h.fetcher.mockImplementationOnce(async () => { read.resolve(); return Response.json(uploadAsset(1, validation)); });
  h.reply(uploadJob(1));
  h.reply(uploadAsset(1));
  h.success(2);
  await h.run("start");
  const task = h.run("accept");
  await read.promise;
  await vi.advanceTimersByTimeAsync(1000);
  expect(h.fetcher).toHaveBeenCalledTimes(3);
  if (validation === "reserved") h.close();
  await vi.advanceTimersByTimeAsync(2000);
  await task;
  expect(h.fetcher).toHaveBeenCalledTimes(validation === "reserved" ? 3 : 9);
  expect(vi.getTimerCount()).toBe(0);
});

it("M4 refuses foreign snapshots and replacement files of the same name and size", async () => {
  const h = mediaHarness();
  await h.run("start");
  h.workspace.saved = { ...saved, media: { ...media, images: [
    { ...images[0], file: new File(["x"], "<a>.png", { type: "image/png" }) }, images[1],
  ] } };
  await h.run("accept");
  expect(h.html()).not.toContain("<dialog");
  h.workspace.saved = { ...saved, media: { ...media, scopeKey: siteScopeKey({ ...scope, siteId: "other" }) } };
  await h.run("start");
  expect(h.state().error).toBe(formatHostedError("RELEASE_MEDIA_MISSING"));
  expect(h.fetcher).not.toHaveBeenCalled();
});

it("M2/M13 shares native focus cleanup and responsive WS1 controls", async () => {
  const fsModule = "node:fs";
  const { readFileSync } = await import(/* @vite-ignore */ fsModule);
  const css: string = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const panel: string = readFileSync(new URL("../HostedPublishingPanel.tsx", import.meta.url), "utf8");
  expect(panel).not.toMatch(/localStorage|sessionStorage|indexedDB/);
  expect(panel).toMatch(/function ReleaseUnsavedModal[\s\S]*dialog\.showModal\(\)[\s\S]*opener\?\.isConnected\) opener\.focus\(\)[\s\S]*release-consent[\s\S]*onCancel=[\s\S]*onClose=[\s\S]*onClick=\{actions.close\}>暂不上传/);
  expect(css).toContain("dialog.release-consent { overflow-wrap: anywhere; }");
  expect(css).toMatch(/dialog.release-consent,\s*\.hosted-inspection dialog.release-unsaved \{[^}]*width: min\(480px/);
  expect(css).toMatch(/\.hosted-inspection :is\(button, summary\) \{[^}]*min-height: 44px;\s*min-width: 44px/);
  expect(css).toContain(".hosted-inspection :is(button, summary):focus-visible { outline: 2px solid var(--indigo)");
  expect(css).toMatch(/@media \(max-width: 720px\)\s*\{\s*\.capture-actions \{ flex-direction: column/);
});

it("M6 sends JPEG with the default site's workspace revision", async () => {
  const siteId = "site-default";
  const fence = new SiteRequestFence(new CloudRequestGuard(session), { ...scope, siteId });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(acceptedUpload(1), { status: 202 }))
    .mockResolvedValueOnce(Response.json(uploadJob(1)))
    .mockResolvedValueOnce(Response.json({ ...uploadAsset(1), measuredMime: "image/jpeg" }))
    .mockResolvedValueOnce(Response.json(captured, { status: 201 }));
  const setup = captureSetup(siteId, vi.fn(), fence, fetcher);
  const file = new File(["a"], "a.jpg", { type: "image/jpeg" });
  const workspace = { dirty: false, save: async () => saved, saved: { ...saved, media: {
    ...media, scopeKey: siteScopeKey({ ...scope, siteId }), images: [{ ...images[0], file }],
  } } };
  await setup.run("start", workspace, bothReady, session);
  await setup.run("accept", workspace, bothReady, session);
  const headers = new Headers(fetcher.mock.calls[0][1]?.headers);
  expect(headers.get("Content-Type")).toBe("image/jpeg");
  expect(JSON.parse(headers.get("X-Asset-Metadata")!).sourceRevision).toBe(saved.expectedWorkspaceRevision);
  expect(fetcher).toHaveBeenCalledTimes(4);
});

it("M4 invalidates consent when a saved revision is replaced and then restored", async () => {
  const h = mediaHarness(true);
  const updated = { ...nextSaved, media };
  h.save.mockResolvedValueOnce(updated);
  await h.run("start");
  await h.run("save");
  expect(h.sync({ ...h.workspace, saved: updated }, session)).toBe(true);
  expect(h.sync(h.workspace, session)).toBe(false);
  await h.run("accept");
  expect(h.fetcher).not.toHaveBeenCalled();
});

import { previewSetup, PrivatePreviewControl } from "../HostedPublishingPanel";

const staged: CardEnvironment = {
  ...previewReady, status: "live", currentReleaseId: targeted.id, activeHostname: previewReady.primaryHostname,
  activeProofReady: true, activeDomainBindingId: "preview-binding", activeDomainGeneration: 3,
  activeBundleKey: targeted.bundleKey, activeContentManifestSha256: targeted.contentManifestSha256,
};
const shop: CardEnvironment = { ...bothReady[0], currentReleaseId: "other" };
type LaunchScope = Parameters<ReturnType<typeof previewSetup>["run"]>[0];
const launchScope: LaunchScope = { session, siteId: scope.siteId, environments: [shop, staged],
  releases: [{ ...targeted, id: "other" }, targeted] };
const synthetic = "A".repeat(41) + "_-";
const issued = () => Response.json({ token: synthetic }, { status: 201 });

function launcher() {
  const guard = new CloudRequestGuard(session);
  const fence = new SiteRequestFence(guard, scope);
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => issued());
  const update = vi.fn<Parameters<typeof previewSetup>[0]>();
  const setup = previewSetup(update, fence, fetcher);
  const access = vi.fn(() => { throw new Error("storage"); });
  for (const key of ["localStorage", "sessionStorage", "indexedDB"]) {
    vi.stubGlobal(key, undefined);
    Object.defineProperty(globalThis, key, { configurable: true, get: access, set: access });
  }
  const nodes = new Set<unknown>();
  const input = { name: "", type: "", value: "" };
  const submit = vi.fn();
  const form = {
    action: "", method: "", enctype: "", target: "", rel: "", hidden: false,
    append: vi.fn(), remove: vi.fn(() => nodes.delete(form)),
    submit() { submit({ connected: nodes.has(form), ...input }); },
  };
  const make = vi.fn((name: string) => name === "form" ? form : input);
  vi.stubGlobal("document", Object.defineProperty({ createElement: make, body: { append: (node: unknown) => nodes.add(node) } },
    "cookie", { get: access, set: access }));
  const run = (value = launchScope) => setup.run(value);
  const html = (ready = true) => renderToStaticMarkup(createElement(PrivatePreviewControl, { ready, state: update.mock.calls.at(-1)?.[0] ?? { busy: false }, launch: () => void run() }));
  function clean() {
    expect(nodes.size).toBe(0);
    expect(input.value).toBe("");
    expect(access).not.toHaveBeenCalled();
    expect(JSON.stringify(update.mock.calls) + html()).not.toContain(synthetic);
  }
  return { ...setup, run, guard, fence, update, fetcher, html, clean, form, input, submit, createElement: make };
}

it("P1 posts the staged release to the distinct preview host once and wipes the form", async () => {
  const h = launcher();
  const wait = deferred<Response>();
  h.fetcher.mockReturnValueOnce(wait.promise);
  const pending = h.run();
  await h.run();
  expect(h.fetcher).toHaveBeenCalledTimes(1);
  const [url, init] = h.fetcher.mock.calls[0];
  expect(String(url)).toMatch(/\/api\/v1\/tenants\/tenant\/sites\/site\/hosting\/releases\/r\/preview-access$/);
  expect(init?.method).toBe("POST");
  expect(init?.body).toBe(JSON.stringify({ expectedPreviewGeneration: 7 }));
  expect(new Headers(init?.headers).has("Idempotency-Key")).toBe(false);
  expect(new Headers(init?.headers).has("Authorization")).toBe(true);
  expect(h.html()).toContain('<button type="button" disabled="" aria-busy="true">打开私密预览</button>');
  expect(h.createElement).not.toHaveBeenCalled();
  wait.resolve(issued());
  await pending;
  expect(shop.primaryHostname).toBe(targeted.canonicalHost);
  expect(targeted.canonicalHost).not.toBe(staged.primaryHostname);
  expect(h.createElement.mock.calls).toEqual([["form"], ["input"]]);
  expect(h.form).toMatchObject({ action: "https://preview.example.org/__preview-access", hidden: true,
    method: "POST", enctype: "application/x-www-form-urlencoded", target: "_blank", rel: "noopener" });
  expect(h.form.append.mock.calls).toEqual([[h.input]]);
  const field = h.submit.mock.calls[0][0];
  expect(new URLSearchParams([[field.name, field.value]]).toString()).toBe("token=" + synthetic);
  expect(h.submit.mock.calls).toEqual([[{ connected: true, name: "token", type: "hidden", value: synthetic }]]);
  expect(h.html()).toContain('<button type="button" aria-busy="false">打开私密预览</button>');
  h.clean();
});

it("P2 accepts preview-only staging with no production primary and generation zero", async () => {
  const h = launcher();
  await h.run({ ...launchScope, environments: [{ ...staged, generation: 0 }, prod], releases: [captured] });
  expect(h.fetcher.mock.calls[0][1]?.body).toBe('{"expectedPreviewGeneration":0}');
  expect(h.submit).toHaveBeenCalledOnce();
  expect(h.form.action).toBe("https://preview.example.org/__preview-access");
  h.clean();
});

it.each(["https://x.org", "x.org/", "x.org\\", "x.org:80", "x.org?", "x.org#", "x.org ", "x.org\n",
  "a@x.org", "X.org", "%00.org", "a..org", "-x.org", "x-.org", "localhost", "127.0.0.1", "shop.example.org", null])("P2 blocks unsafe or production primary %s", async host => {
  const h = launcher();
  await h.run({ ...launchScope, environments: [shop, { ...staged, primaryHostname: host, activeHostname: host }] });
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.createElement).not.toHaveBeenCalled();
  h.clean();
});

it("P2 independently rejects each production host and a missing preview", async () => {
  const h = launcher();
  const host = staged.primaryHostname!;
  await h.run({ ...launchScope, environments: [shop, shop] });
  await h.run({ ...launchScope, environments: [{ ...shop, primaryHostname: host }, staged] });
  await h.run({ ...launchScope, environments: [{ ...shop, activeHostname: host }, staged] });
  await h.run({ ...launchScope, releases: [{ ...targeted, canonicalHost: host }] });
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.createElement).not.toHaveBeenCalled();
  h.clean();
});

const invalidStages: Partial<CardEnvironment>[] = [
  { currentReleaseId: null }, { currentReleaseId: "missing" }, { primaryProofReady: false }, { activeProofReady: false },
  { status: "empty" }, { status: "unpublished" }, { activeDomainBindingId: null }, { activeDomainGeneration: null },
  { activeHostname: "other.example.org" }, { activeBundleKey: null }, { activeContentManifestSha256: null },
  { generation: -1 }, { generation: 1.5 }, { generation: Number.MAX_SAFE_INTEGER + 1 },
];
it.each(invalidStages)("P2 blocks inconsistent staging %j", async change => {
  const h = launcher();
  await h.run({ ...launchScope, environments: [shop, { ...staged, ...change }] });
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.createElement).not.toHaveBeenCalled();
  expect(h.html(false)).toContain('disabled=""');
  h.clean();
});

it.each(["account", "tenant", "site", "logout", "token", "guard", "fence", "unmount", "generation",
  "release", "host", "proof", "activeProof", "binding", "bindingGeneration"])("P3 aborts stalled %s changes even after switch-back", async key => {
  vi.useFakeTimers();
  const h = launcher();
  const wait = deferred<Response>();
  h.fetcher.mockReturnValueOnce(wait.promise);
  const pending = h.run();
  const signal = h.fetcher.mock.calls[0][1]!.signal!;
  const changes: Record<string, Partial<CardEnvironment>> = {
    generation: { generation: 8 }, release: { currentReleaseId: "other" },
    host: { primaryHostname: "new.example.org", activeHostname: "new.example.org" },
    proof: { primaryProofReady: false }, activeProof: { activeProofReady: false },
    binding: { activeDomainBindingId: "new" }, bindingGeneration: { activeDomainGeneration: 4 },
  };
  if (key === "unmount") h.cancel();
  else if (key === "guard") h.guard.invalidate();
  else if (key === "fence") h.fence.invalidate();
  else if (key === "logout" || key === "token") {
    h.guard.noteSession(key === "logout" ? null : { ...session, token: "rotated" });
    h.guard.noteSession(session);
  } else if (["account", "tenant", "site"].includes(key)) {
    h.fence.noteScope({ ...scope, [key + "Id"]: "next" });
    h.fence.noteScope(scope);
  } else {
    h.sync({ ...launchScope, environments: [shop, { ...staged, ...changes[key] }] });
    h.sync(launchScope);
  }
  await vi.advanceTimersByTimeAsync(250);
  expect(signal.aborted).toBe(true);
  const count = h.update.mock.calls.length;
  wait.resolve(issued());
  await pending;
  expect(h.update.mock.calls).toHaveLength(count);
  expect(h.createElement).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  h.clean();
});

const rotated = { ...launchScope, session: { ...session, token: "rotated" } };
function advancePreview(h: ReturnType<typeof launcher>, change: string) {
  if (change === "rotation") {
    h.guard.noteSession(rotated.session);
    return rotated;
  }
  if (change === "guard") h.guard.invalidate();
  else h.fence.invalidate();
  return launchScope;
}

it.each(["rotation", "guard", "fence"])("P3 recovers from idle %s even without a render", async change => {
  const h = launcher();
  h.fetcher.mockRejectedValueOnce(new Error());
  await h.run();
  expect(h.html()).toContain('role="alert"');
  const scope = advancePreview(h, change);
  const pending = h.run(scope);
  expect(h.html()).not.toContain('role="alert"');
  await pending;
  expect(h.submit).toHaveBeenCalledOnce();
  expect(h.form.remove).toHaveBeenCalledOnce();
  h.clean();
});

it.each(["rotation", "guard", "fence"])("P3 recovers from in-flight %s despite stale success or failure", async change => {
  vi.useFakeTimers();
  for (const success of [true, false]) {
    const h = launcher();
    const old = deferred<Response>(), next = deferred<Response>();
    h.fetcher.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
    const first = h.run();
    const scope = advancePreview(h, change);
    if (change === "rotation") h.sync(rotated);
    else await vi.advanceTimersByTimeAsync(250);
    expect(h.fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(h.html()).toContain('<button type="button" aria-busy="false">');
    expect(h.update).toHaveBeenLastCalledWith({ busy: false });
    expect(vi.getTimerCount()).toBe(0);
    const second = h.run(scope);
    h.sync(scope);
    await h.run(scope);
    expect(h.fetcher).toHaveBeenCalledTimes(2);
    const init = h.fetcher.mock.calls[1][1];
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer " + scope.session.token);
    const count = h.update.mock.calls.length;
    if (success) old.resolve(issued());
    else old.reject(new Error("private stack"));
    await first;
    expect(h.update.mock.calls).toHaveLength(count);
    expect(h.html()).toContain('aria-busy="true"');
    expect(h.createElement).not.toHaveBeenCalled();
    next.resolve(issued());
    await second;
    expect(h.submit).toHaveBeenCalledOnce();
    expect(h.form.method).toBe("POST");
    expect(h.form.remove).toHaveBeenCalledOnce();
    expect(h.html()).toContain('aria-busy="false"');
    expect(h.html()).not.toContain('role="alert"');
    expect(vi.getTimerCount()).toBe(0);
    h.clean();
  }
});

it.each(["PREVIEW_DOMAIN_NOT_READY", "DOMAIN_PROOF_EXPIRED", "VERSION_CONFLICT", "RELEASE_CONTAINS_REVOKED_CONTENT",
  "RELEASE_NOT_FOUND", "PERMISSION_DENIED", "RATE_LIMITED", "VALIDATION_FAILED", "ADAPTER_UNAVAILABLE"] as const)("P4 renders only localized %s", async code => {
  const h = launcher();
  h.fetcher.mockResolvedValueOnce(Response.json({ error: { code, message: "raw message" } }, { status: hostingErrors[code] }));
  await h.run();
  expect(h.html()).toContain(renderToStaticMarkup(createElement("p", { role: "alert" }, formatHostedError(code))));
  expect(h.html()).not.toContain("raw message");
  expect(h.createElement).not.toHaveBeenCalled();
  h.clean();
});

it("P4 rejects non-201, malformed grants and transport failures without creating a form", async () => {
  const h = launcher();
  for (const response of [Response.json({ token: synthetic }), Response.json({ token: synthetic }, { status: 202 }),
    new Response(null, { status: 204 }), new Response("{", { status: 201 }),
    ...[{}, { token: 1 }, { token: synthetic, extra: 1 },
      ...[synthetic.slice(1), synthetic + "A", ...["=", "+", "/", " "].map(c => synthetic.slice(1) + c)].map(token => ({ token }))]
      .map(value => Response.json(value, { status: 201 }))]) {
    h.fetcher.mockResolvedValueOnce(response);
    await h.run();
    expect(h.html()).toContain(HOSTED_FALLBACK_ERROR_COPY);
  }
  h.fetcher.mockRejectedValueOnce(new Error("private stack"));
  await h.run();
  expect(h.html()).toContain(HOSTED_FALLBACK_ERROR_COPY);
  expect(h.createElement).not.toHaveBeenCalled();
  h.clean();
});

it("P5 removes the form on submit failure and permits an explicit retry", async () => {
  const h = launcher();
  h.submit.mockImplementationOnce(() => { throw new Error(synthetic); });
  await h.run();
  expect(h.html()).toContain(HOSTED_FALLBACK_ERROR_COPY);
  expect(h.fetcher).toHaveBeenCalledOnce();
  h.clean();
  await h.run();
  expect(h.submit).toHaveBeenCalledTimes(2);
  expect(h.html()).not.toContain('role="alert"');
  h.clean();
});

it("P6 keeps the grant out of navigation, storage, diagnostics and JSX and reuses WS1 controls", async () => {
  const fsModule = "node:fs";
  const { readFileSync } = await import(/* @vite-ignore */ fsModule);
  const source = readFileSync(new URL("../HostedPublishingPanel.tsx", import.meta.url), "utf8").split("function submitPreview")[1];
  expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|cookie|console\.|location\.|window\.open|URLSearchParams|\.message|\.stack/);
  const effect = source.split("function PrivatePreview(scope: PreviewScope)")[1];
  expect(effect).toMatch(/useLayoutEffect\(\(\) => \{\s*setState\(\{ busy: false \}\);\s*const active = previewSetup\(setState\);/);
  expect(effect).toContain("}, [scope.session.token, scope.session.user.id, scope.session.tenant.id, scope.siteId]);");
  expect(source.match(/grant\.token/g)).toHaveLength(1);
  expect(source).toContain("submitPreview(target.host, grant.token)");
  expect(source).toContain('form.action = "https://" + host + "/__preview-access"');
  expect(launcher().html()).toContain('class="hosted-inspection private-preview"');
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  expect(css).toMatch(/\.hosted-inspection \{[^}]*min-width: 0;[^}]*overflow-wrap: anywhere/);
  expect(css).toContain(".private-preview button { max-width: 100%; white-space: normal;");
});

// Bundle the real server sources in memory, outside the app TS project. SQLite never uses pg.
async function rejectRepository() {
  const moduleName = "node:module";
  const { createRequire } = await import(/* @vite-ignore */ moduleName);
  const require = createRequire(import.meta.url);
  const { build } = require("esbuild") as typeof import("esbuild");
  const { fileURLToPath } = require("node:url");
  const root = new URL("../../../server/src/", import.meta.url);
  const result = await build({
    stdin: {
      contents: 'export { SqliteRepository } from "./db/repository.ts"; export { handleHostingRoute } from "./modules/hosting/routes.ts";',
      resolveDir: fileURLToPath(root),
    },
    nodePaths: [fileURLToPath(new URL("../../node_modules/", import.meta.url))],
    bundle: true, platform: "node", format: "esm", write: false,
    define: { "import.meta.url": JSON.stringify(new URL("db/migrations.ts", root).href) },
    plugins: [{ name: "sqlite-only", setup(builder) {
      builder.onResolve({ filter: /^pg$/ }, () => ({ path: "pg", namespace: "unused" }));
      builder.onLoad({ filter: /^pg$/, namespace: "unused" }, () => ({ contents: "export default null" }));
    } }],
  });
  const source = "data:text/javascript;charset=utf-8," + encodeURIComponent(result.outputFiles[0].text);
  const { SqliteRepository, handleHostingRoute } = await import(/* @vite-ignore */ source);
  const repo = new SqliteRepository(":memory:");
  return { repo, handleHostingRoute };
}

it("M16 real SQLite reject route returns the immutable release to draft", async () => {
  const { repo, handleHostingRoute } = await rejectRepository();
  try {
    const { tenant, user } = await repo.registerUserWithTenant({
      email: "owner@example.invalid", displayName: "Owner", password: crypto.randomUUID(), tenantName: "Shop",
    });
    const now = new Date().toISOString();
    const db = repo.db;
    db.prepare(`INSERT INTO hosted_domains(tenant_id,site_id,id,environment,kind,hostname,is_primary,status,
      domain_generation,created_by,created_at,updated_at)
      VALUES (?,'site-default','binding','production','custom','shop.example',1,'ready',1,?,?,?)`)
      .run(tenant.id, user.id, now, now);
    db.prepare(`INSERT INTO hosted_releases(tenant_id,site_id,id,release_number,kind,status,version,base_generation,
      source_workspace_revision,source_site_revision,renderer_version,canonical_host,canonical_domain_environment,
      canonical_domain_binding_id,preview_only_host,frozen_input_json,frozen_input_sha256,bundle_key,content_manifest_json,
      content_manifest_sha256,artifact_count,artifact_total_bytes,diff_summary_json,preflight_json,created_by,
      created_at,updated_at,submitted_by,submitted_at,preview_verified_at)
      VALUES (?,'site-default','r',8,'standard','awaiting_review',3,0,1,1,'1','shop.example','production',
      'binding',0,'{}',?,?,'{}',?,1,1,'{}','{}',?,?,?,?,?,?)`)
      .run(tenant.id, release.bundleKey, release.bundleKey, release.contentManifestSha256, user.id, now, now, user.id, now, now);
    const receipts: unknown[] = [];
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input), "https://offline.invalid");
      const prefix = "/api/v1/tenants/" + tenant.id;
      expect(url.pathname).toBe(prefix + "/sites/site-default/hosting/releases/r/reject");
      const idemKey = new Headers(init?.headers).get("Idempotency-Key");
      expect(idemKey).toMatch(/^hosting:/);
      try {
        const result = await handleHostingRoute(repo, undefined, {
          tenantId: tenant.id, method: init?.method, subPath: url.pathname.slice(prefix.length),
          query: url.searchParams, traceId: "test", reserved: [], idemKey,
        }, async () => user.id, async () => JSON.parse(String(init?.body)));
        receipts.push(result);
        return Response.json(result.body, { status: result.status });
      } catch (error) {
        const { code, statusCode } = error as CloudApiError;
        receipts.push({ code, statusCode });
        return Response.json({ error: { code, message: "diagnostic" } }, { status: statusCode });
      }
    });
    const s = reviewFixture();
    s.session = { ...session, tenant: { ...session.tenant, id: tenant.id }, user: { ...session.user, id: user.id } };
    s.siteId = "site-default";
    s.primary = null;
    s.row.version = 2;
    const h = reviewHarness(s, fetcher);
    h.actions.open(s);
    h.actions.reject();
    for (const blank of ["", "  ", "\t\n"]) {
      await h.actions.confirm(s, blank);
      expect(h.html()).toContain("请填写退回原因。");
    }
    expect(fetcher).not.toHaveBeenCalled();
    await h.actions.confirm(s, "修改");
    expect(receipts[0]).toEqual({ statusCode: 409, code: "VERSION_CONFLICT" });
    expect(h.html()).toContain(formatHostedError("VERSION_CONFLICT"));
    s.row.version = 3;
    db.exec("UPDATE memberships SET role='operator'");
    h.actions.open(s);
    h.actions.reject();
    await h.actions.confirm(s, "修改");
    expect(receipts[1]).toEqual({ statusCode: 403, code: "PERMISSION_DENIED" });
    expect(db.prepare("SELECT status,version FROM hosted_releases").get()).toEqual({ status: "awaiting_review", version: 3 });
    db.exec("UPDATE memberships SET role='reviewer'");
    await h.actions.confirm(s, "  修改 ");
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(JSON.parse(String(fetcher.mock.calls[2][1]?.body))).toEqual({ expectedReleaseVersion: 3, reason: "修改" });
    expect(s.refresh).toHaveBeenCalledOnce();
    expect(h.state().step).toBeUndefined();
    expect(receipts[2]).toEqual({ status: 200, body: {
      id: "r", version: 4, status: "draft", selfApproved: false, approvalDigest: null,
    } });
    expect(db.prepare("SELECT frozen_input_json FROM hosted_releases").get().frozen_input_json).toBe("{}");
    expect(db.prepare("SELECT reason FROM audit_logs WHERE action='hosting.reject'").all()).toEqual([{ reason: "修改" }]);
    expect(db.prepare("SELECT * FROM outbox_events WHERE event_type='release.v1.rejected'").all()).toHaveLength(1);
  } finally {
    await repo.close();
  }
});


import { HostedReleaseReview, ReleaseReviewView, reviewSetup, showReviewDialog } from "../HostedPublishingPanel";

type ReviewFixture = Parameters<typeof HostedReleaseReview>[0];
function reviewFixture(status: ReviewFixture["row"]["status"] = "awaiting_review"): ReviewFixture {
  return {
    session, siteId: "site", canReview: true, canSubmit: true, previewVerified: true,
    approvers: 1, otherPublisher: false, workspace: vi.fn(), refresh: vi.fn(),
    production: { ...production, primaryHostname: "shop.example", primaryProofReady: true, currentReleaseId: null, generation: 0 },
    primary: { environment: "production", isPrimary: true, proofReady: true, hostname: "shop.example", id: "binding", domainGeneration: 2 },
    row: {
      ...release, kind: "standard", canonicalDomainEnvironment: "production", status, baseGeneration: 0, baseReleaseId: null,
      approvedPolicyVersion: status === "approved" ? "m3-r8" : null, approvedBy: null,
      approvedDomainGeneration: status === "approved" ? 1 : null, approvedDomainBindingId: status === "approved" ? "binding" : null,
      checks: [], preflight: { ...release.preflight, blockingCodes: [] },
    },
  };
}

function reviewHarness(s: ReviewFixture, fetcher = vi.fn<typeof fetch>()) {
  const fence = new SiteRequestFence(new CloudRequestGuard(s.session), scope);
  const update = vi.fn<Parameters<typeof reviewSetup>[0]>();
  const actions = reviewSetup(update, fence, fetcher);
  const state = () => update.mock.calls.at(-1)?.[0] ?? { busy: false };
  const html = () => renderToStaticMarkup(createElement(ReleaseReviewView, { scope: s, state: state(), actions }));
  return { fence, update, actions, state, html, fetcher };
}


it.each(["draft", "awaiting_review"] as const)("renders omission labels and safe fallbacks for %s", status => {
  const item = (id: string) => id === "hidden-product" ? "商品甲" : undefined;
  const omissionReason = (id: string) => id === "hidden-product" ? "图片缺失" : undefined;
  for (const [labels, expected] of [
    [{ item, omissionReason }, "商品甲：图片缺失。"],
    [{ item }, "商品甲：未提供原因。"],
    [{ omissionReason }, "商品 1：图片缺失。"],
    [{ item: () => undefined, omissionReason: () => undefined }, "商品 1：未提供原因。"],
    [undefined, "商品 1：未提供原因。"],
  ] as const) {
    const s = reviewFixture(status);
    if (labels) s.labels = labels;
    const h = reviewHarness(s);
    h.actions.open(s);
    expect(h.state().step).toBe(status === "draft" ? "submit" : "approve");
    const html = h.html();
    expect(html).toContain("未包含在此版本中的内容（1）");
    expect(html).toContain(expected);
    expect(html).not.toMatch(/hidden-product|hidden-user/);
  }
});

it.each([
  { otherPublisher: true, approvers: 1, expected: 1 },
  { otherPublisher: false, approvers: 2, expected: 1 },
  { otherPublisher: false, approvers: 1, expected: 0 },
])("shows the separation note only to the actual approver with %o", ({ otherPublisher, approvers, expected }) => {
  const s = { ...reviewFixture(), otherPublisher, approvers };
  const pending = reviewHarness(s);
  pending.actions.open(s);
  expect(pending.state().step).toBe("approve");
  expect(pending.html()).not.toContain("此版本由你批准");
  const approved = { ...reviewFixture("approved"), otherPublisher, approvers };
  approved.row.approvedDomainGeneration = 2;
  approved.row.approvedBy = "another-reviewer";
  expect(reviewHarness(approved).html()).not.toContain("此版本由你批准");
  approved.row.approvedBy = session.user.id;
  const html = reviewHarness(approved).html();
  expect(html.match(/此版本由你批准/g) ?? []).toHaveLength(expected);
  if (expected) expect(html).toContain("此版本由你批准，且站点还有其他可发布成员或多位审核成员，需要由其他有发布权限的成员发布。");
});

it("M1–M6 gates submission and approval, sends exact preconditions and a fresh key after resubmission", async () => {
  const s = reviewFixture("draft");
  const h = reviewHarness(s);
  const { open, confirm } = h.actions;
  for (const change of [{ previewVerified: false }, { canSubmit: false }, { primary: null },
    { row: { ...s.row, previewOnlyHost: true } }]) {
    const blocked = { ...s, ...change };
    open(blocked);
    await confirm(blocked);
    expect(h.state().step).toBeUndefined();
  }
  s.row.preflight.blockingCodes = ["RELEASE_MEDIA_MISSING", "RELEASE_CHECK_FAILED"];
  open(s);
  expect(h.html()).toMatch(/disabled="">提交审核.*请先处理 2 个阻止发布的问题。/);
  expect(h.fetcher).not.toHaveBeenCalled();
  s.row.preflight.blockingCodes = [];
  s.row.rejectedBy = "reviewer";
  open(s);
  expect(h.html()).toContain("提交 v8 审核");
  expect(h.html()).toContain("版本内容在创建时已固定，提交后也不能修改。如需修改，请在工作区编辑后创建新版本。");
  expect(h.html()).toContain("你是此站点唯一有审核权限的成员");
  const bundle = { bundleKey: release.bundleKey, contentManifestSha256: release.contentManifestSha256 };
  h.fetcher.mockResolvedValueOnce(Response.json({ id: "r", version: 4, status: "awaiting_review", selfApproved: false, approvalDigest: null }));
  await confirm(s);
  expect(String(h.fetcher.mock.calls[0][0])).toContain("/r/submit");
  expect(JSON.parse(String(h.fetcher.mock.calls[0][1]?.body))).toEqual({ ...bundle, expectedReleaseVersion: 3 });
  s.row = { ...s.row, status: "awaiting_review", version: 4, submittedBy: session.user.id };
  s.approvers = 2;
  open(s);
  expect(h.html()).toContain("审核 v8");
  expect(h.html()).toContain("此版本的创建人和提交人不能审核");
  expect(h.html()).not.toContain("需要由其他有发布权限的成员发布。");
  expect(h.html()).toContain('disabled="">批准');
  await confirm(s);
  expect(h.fetcher).toHaveBeenCalledTimes(1);
  s.approvers = 1;
  open(s);
  expect(h.html()).not.toContain("需要由其他有发布权限的成员发布。");
  h.fetcher.mockResolvedValueOnce(Response.json({ id: "r", version: 5, status: "approved", selfApproved: true, approvalDigest: approved.approvalDigest }));
  await confirm(s);
  expect(String(h.fetcher.mock.calls[1][0])).toContain("/r/approve");
  expect(JSON.parse(String(h.fetcher.mock.calls[1][1]?.body))).toEqual({
    ...bundle, expectedReleaseVersion: 4, expectedBaseGeneration: 0, expectedBaseReleaseId: null,
    expectedDomainBindingId: "binding", expectedDomainGeneration: 2, expectedPolicyVersion: "m3-r8",
  });
  const keys = h.fetcher.mock.calls.map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"));
  expect(new Set(keys).size).toBe(2);
  for (const key of keys) expect(key).toMatch(/^hosting:[a-f0-9-]{36}$/);
  expect(s.refresh).toHaveBeenCalledTimes(2);
});

it("M7/M12/M15 shows a labelled reject dialog with native focus, cancellation and connected focus return", async () => {
  const s = reviewFixture();
  s.otherPublisher = true;
  const h = reviewHarness(s);
  h.actions.open(s);
  expect(h.html()).toContain("请在预览环境中查看此版本，并核对下方变更与阻止发布列表。");
  expect(h.html()).not.toContain("需要由其他有发布权限的成员发布。");
  h.actions.reject();
  expect(h.html()).toMatch(/<dialog .*aria-modal="true" aria-labelledby="[^"]+" aria-busy="false".*退回 v8.*退回原因（必填）.*<textarea .*required.*确认退回.*取消/);
  const dialog = { showModal: vi.fn(), close: vi.fn() };
  const opener = { isConnected: true, focus: vi.fn() };
  for (const connected of [true, false]) {
    opener.isConnected = connected;
    showReviewDialog(dialog as unknown as HTMLDialogElement, opener as unknown as HTMLButtonElement)();
  }
  expect(dialog.showModal).toHaveBeenCalledTimes(2);
  expect(dialog.close).toHaveBeenCalledTimes(2);
  expect(opener.focus).toHaveBeenCalledOnce();
  const fsModule = "node:fs";
  const { readFileSync } = await import(/* @vite-ignore */ fsModule);
  const panel = readFileSync(new URL("../HostedPublishingPanel.tsx", import.meta.url), "utf8");
  expect(panel.split("function ReleaseReviewView")[1]).toMatch(/showReviewDialog.*[\s\S]*onCancel=.*event.preventDefault\(\); actions.close\(\);[\s\S]*onClose=.*actions.close\(\)/);
  expect(panel).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  expect(css).toContain(".release-review textarea:focus-visible { outline: 2px solid var(--indigo)");
  h.actions.close();
  expect(h.html()).not.toContain("<dialog");
});

it("M8–M10 distinguishes renewed, replaced, unknown and policy-stale approvals", async () => {
  const s = reviewFixture("approved");
  const h = reviewHarness(s);
  const { open, confirm } = h.actions;
  s.canSubmit = false;
  open(s);
  expect(h.html()).toContain("所有权验证已续期");
  expect(h.html()).not.toContain("重新提交审核");
  s.canSubmit = true;
  open(s);
  expect(h.html()).toContain("重新提交审核");
  h.fetcher.mockResolvedValueOnce(Response.json({ id: "r", version: 4, status: "awaiting_review", selfApproved: false, approvalDigest: null }));
  await confirm(s);
  expect(String(h.fetcher.mock.calls[0][0])).toContain("/r/submit");
  s.row.approvedDomainGeneration = 2;
  s.row.approvedPolicyVersion = "old";
  open(s);
  expect(h.html()).toMatch(/审核已失效.*批准后，发布规则已更新.*重新提交审核/);
  s.primary!.id = "replacement";
  open(s);
  expect(h.html()).toMatch(/已更换为新域名.*前往工作区创建新版本/);
  expect(h.html()).not.toContain("重新提交审核");
  await confirm(s);
  expect(s.workspace).toHaveBeenCalledOnce();
  expect(h.fetcher).toHaveBeenCalledOnce();
  s.primary = null;
  open(s);
  expect(h.html()).not.toContain("<dialog");
});

it.each([...Object.keys(hostingErrors), "UNKNOWN"])("M11 maps %s without diagnostics", async code => {
  const s = reviewFixture();
  const h = reviewHarness(s);
  h.actions.open(s);
  h.fetcher.mockResolvedValueOnce(Response.json({ error: { code, message: "diagnostic" } },
    { status: hostingErrors[code as keyof typeof hostingErrors] ?? 500 }));
  await h.actions.confirm(s);
  expect(h.state().error).toBe(formatHostedError(code));
  expect(h.html()).toContain('role="alert">' + renderToStaticMarkup(formatHostedError(code)));
  expect(h.html()).not.toContain("diagnostic");
  expect(JSON.parse(String(h.fetcher.mock.calls[0][1]?.body)).expectedPolicyVersion).toBe("m3-r8");
});

it.each(["token", "user", "tenant", "site", "release", "version", "domain", "fence", "close", "dispose"])(
  "M13/M14 isolates a stalled review on %s and drops late settlement", async change => {
    vi.useFakeTimers();
    const s = reviewFixture();
    const h = reviewHarness(s);
    const pending = deferred<Response>();
    h.fetcher.mockReturnValueOnce(pending.promise);
    h.actions.open(s);
    const first = h.actions.confirm(s);
    await h.actions.confirm(s);
    expect(h.fetcher).toHaveBeenCalledOnce();
    expect(h.html()).toContain('aria-busy="true"');
    const next = { ...s };
    switch (change) {
      case "token": next.session = { ...session, token: "next" }; break;
      case "user": next.session = { ...session, user: { ...session.user, id: "other" } }; break;
      case "tenant": next.session = { ...session, tenant: { ...session.tenant, id: "other" } }; break;
      case "site": next.siteId = "new"; break;
      case "release": next.row = { ...s.row, id: "new" }; break;
      case "version": next.row = { ...s.row, version: 4 }; break;
      case "domain": next.primary = { ...s.primary!, domainGeneration: 3 }; break;
      case "fence": h.fence.invalidate(); vi.advanceTimersByTime(200); break;
      case "close": h.actions.close(); break;
      case "dispose": h.actions.cancel(); break;
    }
    h.actions.sync(next);
    expect(h.fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    h.actions.open(next);
    h.fetcher.mockRejectedValueOnce(new Error("diagnostic"));
    await h.actions.confirm(next);
    expect(h.fetcher).toHaveBeenCalledTimes(change === "dispose" ? 1 : 2);
    const count = h.update.mock.calls.length;
    pending.resolve(Response.json({ id: "r", version: 4, status: "approved", selfApproved: false, approvalDigest: approved.approvalDigest }));
    await first;
    expect(h.update).toHaveBeenCalledTimes(count);
    expect(s.refresh).not.toHaveBeenCalled();
    vi.useRealTimers();
  });


it("M13 re-arms on entry and prevents a late rejection from changing a replacement dialog", async () => {
  const s = reviewFixture();
  const h = reviewHarness(s);
  h.actions.open(s);
  h.actions.reject();
  const pending = deferred<Response>();
  h.fetcher.mockReturnValueOnce(pending.promise);
  const first = h.actions.confirm(s, "修改");
  h.fence.invalidate();
  h.actions.open(s);
  expect(h.fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(h.state()).toEqual({ step: "approve", busy: false });
  pending.reject(new Error("late"));
  await first;
  expect(h.state()).toEqual({ step: "approve", busy: false });
  h.fetcher.mockResolvedValueOnce(Response.json({ id: "wrong", status: "approved", version: 4,
    approvalDigest: approved.approvalDigest, selfApproved: false }));
  await h.actions.confirm(s);
  expect(h.state().error).toBe(HOSTED_FALLBACK_ERROR_COPY);
  expect(s.refresh).not.toHaveBeenCalled();
});

type ReviewProvider = NonNullable<Parameters<typeof inspectionSetup>[6]>;
const authority = { previewVerified: true, canSubmit: true, canReview: true, approvers: 1, otherPublisher: false };
function composition(resolve: ReviewProvider["resolve"] = async request => ({ request, authority })) {
  const { production, primary, row } = reviewFixture("draft");
  const pair: [CardEnvironment, CardEnvironment] = [env, production];
  const h = inspector(pair, { resolve, workspace: vi.fn() });
  const binding = { ...candidate, ...primary, status: "ready" };
  const detail = { ...row, jobId: null };
  const snapshots = [{ environments: [production, env] }, { domains: [binding] }];
  return { ...h, detail, binding, snapshots };
}

it("6a skips review entirely for a preview-only draft without a production primary", async () => {
  const resolve = vi.fn(async () => null);
  const harness = inspector([previewReady, prod], { resolve, workspace: vi.fn() });
  const detail = { ...reviewFixture("draft").row, ...captured, jobId: null };
  harness.reply(delta, detail);
  await harness.open("r");
  expect(harness.view().drawer?.detail).toEqual(detail);
  expect(resolve).not.toHaveBeenCalled();
  expect(harness.fetcher).toHaveBeenCalledTimes(2);
  for (const [view] of harness.update.mock.calls) {
    expect(view.drawer?.review).toBeUndefined();
    expect(view.drawer?.refresh).toBeUndefined();
    expect(view.staleIds).toEqual([]);
  }
  expect(inspectHtml(harness)).not.toMatch(/版本审核|刷新状态/);
  harness.cancel();
});

it("6a keeps one job poll through missing authority and a stale retry", async () => {
  vi.useFakeTimers();
  const resolve = vi.fn(async () => null);
  const harness = composition(resolve);
  const detail = { ...harness.detail, jobId: "j" };
  harness.reply(delta, detail, queued, detail);
  await harness.open("r");
  await vi.advanceTimersByTimeAsync(0);
  expect(harness.fetcher).toHaveBeenCalledTimes(3);
  expect(harness.view().drawer).toMatchObject({ jobBusy: true, job: { status: "queued" }, refresh: "stale" });
  expect(inspectHtml(harness)).toContain("排队中");
  await harness.retry();
  expect(resolve).toHaveBeenCalledTimes(2);
  expect(harness.fetcher).toHaveBeenCalledTimes(4);
  expect(harness.view().drawer?.jobBusy).toBe(true);
  expect(vi.getTimerCount()).toBe(1);
  const pending = deferred<Response>();
  harness.fetcher.mockImplementationOnce(() => pending.promise);
  await vi.advanceTimersByTimeAsync(2000);
  expect(harness.fetcher).toHaveBeenCalledTimes(5);
  harness.reply(detail);
  await harness.retry();
  expect(harness.fetcher).toHaveBeenCalledTimes(6);
  pending.resolve(Response.json({ ...queued, status: "succeeded" }));
  await vi.advanceTimersByTimeAsync(0);
  expect(harness.view().drawer).toMatchObject({ jobBusy: false, job: { status: "succeeded" }, refresh: "stale" });
  expect(harness.view().staleIds).toEqual(["r"]);
  expect(harness.view().drawer?.review).toBeUndefined();
  expect(inspectHtml(harness)).not.toContain("版本审核");
  expect(vi.getTimerCount()).toBe(0);
  harness.cancel();
});

it("6a starts one publishing poll on retry after failed open and reconciles once", async () => {
  vi.useFakeTimers();
  const resolve = vi.fn(async () => null);
  const harness = composition(resolve);
  harness.reply({ releases: [publishing], nextCursor: null }, delta, {});
  await harness.more();
  await harness.open("r");
  expect(harness.view().drawer?.refresh).toBe("stale");
  expect(harness.fetcher).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
  harness.reply(publishing, queued, { ...queued, status: "running" }, { ...queued, status: "succeeded" }, published);
  await Promise.all([harness.retry(), harness.retry()]);
  await harness.retry();
  expect(harness.fetcher).toHaveBeenCalledTimes(5);
  expect(harness.view().drawer?.detailError).toBeUndefined();
  expect(harness.view().drawer?.job?.status).toBe("queued");
  expect(vi.getTimerCount()).toBe(1);
  await vi.advanceTimersByTimeAsync(2000);
  expect(harness.view().drawer?.job?.status).toBe("running");
  expect(vi.getTimerCount()).toBe(1);
  await vi.advanceTimersByTimeAsync(2000);
  expect(harness.view().drawer).toMatchObject({ detail: published, jobBusy: false, job: { status: "succeeded" } });
  expect(harness.view().rows).toEqual([published]);
  expect(harness.view().staleIds).toEqual([]);
  expect(resolve).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  await vi.advanceTimersByTimeAsync(6000);
  expect(harness.fetcher).toHaveBeenCalledTimes(8);
  harness.cancel();
});

it("6a composes inside the drawer and rereads detail and authority after submit", async () => {
  const h = composition();
  h.reply({ releases: [h.detail], nextCursor: null }, delta, h.detail, ...h.snapshots);
  await h.more();
  await h.open("r");
  expect(inspectHtml(h)).toMatch(/<dialog[\s\S]*提交审核[\s\S]*<\/dialog>/);
  const s = h.view().drawer!.review!;
  const review = reviewHarness(s);
  review.actions.open(s);
  review.fetcher.mockResolvedValueOnce(Response.json({
    id: "r", status: "awaiting_review", version: 4, selfApproved: false, approvalDigest: null,
  }));
  const delayed = deferred<Response>();
  h.fetcher.mockImplementationOnce(() => delayed.promise);
  await review.actions.confirm(s);
  expect(h.view().drawer?.review).toBeUndefined();
  expect(inspectHtml(h)).toContain("正在刷新版本信息");
  h.reply(...h.snapshots);
  delayed.resolve(Response.json({ ...h.detail, version: 4, status: "awaiting_review" }));
  await vi.waitFor(() => expect(h.view().drawer?.review?.row.version).toBe(4));
  expect(h.view().rows[0].status).toBe("awaiting_review");
  expect(inspectHtml(h)).toContain(">审核</button>");
  review.actions.cancel();
  h.cancel();
});

it("6a preserves inspection without authority and fails closed on incomplete or conflicting inputs", async () => {
  for (const mode of ["absent", "foreign", "missing", "ambiguous", "mismatch", "proof"]) {
    const h = composition(async request => mode === "absent" ? null : {
      request: mode === "foreign" ? { ...request, siteId: "other" } : request,
      authority: mode === "missing" ? { ...authority, approvers: NaN } : authority,
    });
    const binding = { ...h.binding, hostname: mode === "mismatch" ? "other.example" : h.binding.hostname,
      proofReady: mode !== "proof" };
    h.reply(delta, h.detail, h.snapshots[0], { domains: mode === "ambiguous" ? [binding, binding] : [binding] });
    await h.open("r");
    expect(h.view().drawer?.detail?.id).toBe("r");
    expect(inspectHtml(h)).not.toContain("版本审核");
    expect(h.view().drawer?.refresh).toBe("stale");
    h.cancel();
  }
});

it("6a retains the transition floor through stale retry and reopen", async () => {
  const h = composition();
  h.reply(delta, h.detail, ...h.snapshots, h.detail, delta, { ...h.detail, version: 4 });
  await h.open("r");
  await h.view().drawer!.review!.refresh("awaiting_review");
  expect(h.view().drawer?.refresh).toBe("stale");
  h.close();
  await h.open("r");
  expect(h.view().drawer?.review).toBeUndefined();
  expect(inspectHtml(h)).toContain("刷新状态");
  h.reply({ ...h.detail, version: 4, status: "awaiting_review" }, ...h.snapshots);
  await h.retry();
  expect(h.view().drawer?.review?.row.version).toBe(4);
  expect(h.view().staleIds).toEqual([]);
  h.cancel();
});

it.each(["site", "tenant", "account", "token", "logout", "close", "cancel", "reopen"])(
  "6a ignores late authority success and failure after %s", async change => {
    for (const fail of [true, false]) {
      const gate = deferred<void>(), started = deferred<AbortSignal>();
      let first = true;
      const h = composition(async request => {
        if (first) {
          first = false;
          started.resolve(request.signal);
          await gate.promise;
        }
        return { request, authority };
      });
      h.reply(delta, h.detail);
      const opening = h.open("r");
      const signal = await started.promise;
      if (change === "reopen") {
        h.reply(delta, { ...h.detail, version: 5 }, ...h.snapshots);
        await h.open("r");
      } else if (change === "close" || change === "cancel") h[change]();
      else if (change === "logout") h.guard.noteSession(null);
      else if (change === "token") h.guard.noteSession({ ...session, token: "replacement" });
      else {
        h.fence.noteScope({ ...scope, [change + "Id"]: "changed" });
        h.fence.noteScope(scope);
      }
      if (["close", "cancel", "reopen"].includes(change)) expect(signal.aborted).toBe(true);
      const before = h.view();
      if (fail) gate.reject(new Error("private"));
      else gate.resolve();
      await opening;
      expect(h.view()).toBe(before);
      expect(h.view().drawer?.review?.row.version).toBe(change === "reopen" ? 5 : undefined);
      h.cancel();
    }
  },
);

it("6a discards an older refresh failure after a newer same-selection success", async () => {
  const h = composition();
  h.reply(delta, h.detail, ...h.snapshots);
  await h.open("r");
  const refresh = h.view().drawer!.review!.refresh;
  const old = deferred<Response>();
  h.fetcher.mockImplementationOnce(() => old.promise);
  const pending = refresh("awaiting_review");
  h.reply({ ...h.detail, version: 4, status: "awaiting_review" }, ...h.snapshots);
  await refresh("awaiting_review");
  const latest = h.view();
  expect(latest.drawer?.review?.row.version).toBe(4);
  old.resolve(Response.json({}));
  await pending;
  expect(h.view()).toBe(latest);
  h.cancel();
});

function panelHarness() {
  const { pair, binding, detail } = composition();
  const invalidate = vi.fn();
  const resolve = vi.fn<ReviewProvider["resolve"]>(async request => ({ request, authority }));
  const h = inspector(pair, { resolve, workspace: vi.fn() }, invalidate);
  const snapshot = (generation: number) => ({ environments: [env, { ...pair[1], generation }] });
  const page = (row: typeof detail) => ({ releases: [row], nextCursor: null });
  return { ...h, domains: { domains: [binding] }, detail, invalidate, resolve, snapshot, page };
}

it("6b composes one pair with capture, preview and history only for valid sessions", () => {
  const props = { session, siteId: scope.siteId, workspace: captureHarness(false).workspace, environments: bothReady };
  const render = (changes = {}) => renderToStaticMarkup(createElement(HostedPublishingPanel, { ...props, ...changes }));
  expect(render({ session: null })).toBe("");
  expect(render({ siteId: "" })).toBe("");
  const html = render();
  for (const label of ["托管发布", "创建发布版本", "私密预览", "发布历史"]) {
    expect(html.split('aria-label="' + label + '"')).toHaveLength(2);
  }
});

it("6b capture supersedes old history and keeps success feedback on generation regression", async () => {
  const h = panelHarness();
  const old = deferred<Response>();
  h.fetcher.mockImplementationOnce(() => old.promise);
  const pending = h.more();
  const c = captureHarness(false);
  const done = vi.fn(() => h.reload());
  const capture = captureSetup(scope.siteId, c.update, c.fence, c.fetcher, done);
  h.reply(h.snapshot(2), h.page(h.detail));
  await capture.run("start", c.workspace, [previewReady, prod], session);
  expect(done).toHaveBeenCalledTimes(1);
  await done.mock.results[0].value;
  old.resolve(Response.json({ releases: [], nextCursor: "Mg" }));
  await pending;
  expect(h.view().rows).toEqual([h.detail]);
  expect(h.view().cursor).toBeNull();
  h.reply(h.snapshot(1), { releases: [], nextCursor: null });
  await h.reload();
  expect(h.view().error).toBeTruthy();
  expect(h.view().environments).toEqual(h.snapshot(2).environments);
  expect(c.html()).toContain("已创建版本 v9");
  h.reply(h.snapshot(3), h.page(h.detail));
  await h.more();
  expect(h.view().error).toBeUndefined();
  expect(c.fetcher).toHaveBeenCalledTimes(1);
  h.cancel();
  capture.cancel();
});

it("6b preserves equivalent drawer and retries regressed review history", async () => {
  const h = panelHarness();
  h.reply(delta, h.detail, h.snapshot(0), h.domains);
  await h.open("r");
  const review = h.view().drawer!.review!;
  h.reply(h.snapshot(0), h.page(h.detail));
  await h.reload();
  expect(h.view().drawer?.review).toBe(review);
  expect(h.resolve).toHaveBeenCalledTimes(1);
  h.reply(h.snapshot(1), h.page(h.detail));
  await review.refresh("awaiting_review");
  expect(h.view().drawer?.refresh).toBe("stale");
  expect(h.view().drawer?.review).toBeUndefined();
  const next = { ...h.detail, version: 4, status: "awaiting_review" as const };
  h.reply(h.snapshot(2), h.page(next), next, h.domains);
  await h.retry();
  expect(h.view().drawer?.review?.row).toEqual(next);
  expect(h.view().rows).toEqual([next]);
  expect(h.view().environments).toEqual(h.snapshot(2).environments);
  expect(h.fetcher).toHaveBeenCalledTimes(12);
  h.cancel();
});

it("6b terminal job refreshes history without inferring activation", async () => {
  const h = panelHarness();
  const next = { ...h.detail, status: "approved" as const, version: 4 };
  h.reply(delta, publishing, { ...queued, status: "succeeded" }, h.snapshot(0), h.page(next),
    { ...next, approvalDigest: approved.approvalDigest }, h.domains);
  await h.open("r");
  expect(h.view().rows).toEqual([next]);
  expect(h.view().drawer?.detail?.approvalDigest).toBe(approved.approvalDigest);
  expect(h.view().environments?.every(e => e.currentReleaseId === null)).toBe(true);
  expect(h.fetcher).toHaveBeenCalledTimes(7);
  h.cancel();
});

it.each(["site", "tenant", "account", "token", "logout", "fence"])("6b aborts snapshot, detail and diff on %s", async mode => {
  vi.useFakeTimers();
  const h = panelHarness();
  const late = deferred<Response>();
  h.fetcher.mockImplementation(() => late.promise);
  const pending = Promise.all([h.reload(), h.open("r")]);
  const count = h.update.mock.calls.length;
  if (mode === "site") h.fence.noteScope({ ...scope, siteId: "next" });
  else if (mode === "account") h.fence.noteScope({ ...scope, accountId: "next" });
  else if (mode === "tenant") h.guard.noteSession({ ...session, tenant: { id: "next" } });
  else if (mode === "token") h.guard.noteSession({ ...session, token: "next" });
  else if (mode === "logout") h.guard.noteSession(null);
  else h.fence.invalidate();
  await vi.advanceTimersByTimeAsync(250);
  expect(h.invalidate).toHaveBeenCalledTimes(1);
  expect(h.fetcher).toHaveBeenCalledTimes(4);
  for (const [, init] of h.fetcher.mock.calls) expect(init?.signal?.aborted).toBe(true);
  late.reject(new Error("late"));
  await pending;
  expect(h.update).toHaveBeenCalledTimes(count);
  expect(vi.getTimerCount()).toBe(0);
});

it("6b drops superseded snapshot failures and preserves the selected review and its labels", async () => {
  const h = panelHarness();
  h.reply(delta, h.detail, h.snapshot(0), h.domains);
  await h.open("r");
  const old = deferred<Response>();
  h.fetcher.mockImplementationOnce(() => old.promise);
  h.reply(h.page(h.detail), h.snapshot(0), h.page(h.detail));
  const pending = h.reload();
  await h.reload();
  const current = h.view();
  old.reject(new Error("late"));
  await pending;
  expect(h.view()).toBe(current);
  const labels = { item: () => "目录商品", member: () => "成员乙", omissionReason: () => "缺图" };
  const html = renderToStaticMarkup(createElement(InspectionView, {
    environments: h.pair, view: current, actions: h, labels,
  }));
  expect(html).toContain("成员乙");
  expect(html).toContain("目录商品：缺图。");
  expect(html).toContain("目录商品 · 移除");
  const s = current.drawer!.review!;
  const review = reviewHarness(s);
  review.actions.open(s);
  s.labels = labels;
  review.actions.sync(s);
  expect(review.html()).toContain("目录商品：缺图。");
  s.labels = undefined;
  review.actions.sync(s);
  expect(review.html()).toContain("商品 1：未提供原因。");
  expect(h.resolve).toHaveBeenCalledTimes(1);
  review.actions.cancel();
  h.cancel();
});

it("6b memoizes provider callbacks independently of labels and snapshot renders", async () => {
  const fsModule = "node:fs";
  const { readFileSync } = await import(/* @vite-ignore */ fsModule);
  const panel = readFileSync(new URL("../HostedPublishingPanel.tsx", import.meta.url), "utf8");
  expect(panel).toMatch(/const source = useMemo\(.*\[resolve, navigate\]\)/);
  expect(panel).toContain("<InspectionView environments={pair} labels={labels}");
  expect(panel).toContain("<HostedReleaseReview {...drawer.review} labels={labels}");
  expect(panel).toContain("<Preflight diff={row.preflight} labels={scope.labels ?? {}}");
  expect(panel).toContain("scope, identity.epoch, ticket.generation, ticket.siteGeneration");
});

it("6b clears approved digest while authority is missing or stale", async () => {
  const h = panelHarness();
  h.resolve.mockResolvedValueOnce(null);
  h.reply(delta, { ...approved, jobId: null });
  await h.open("r");
  expect(h.view().drawer?.refresh).toBe("stale");
  expect(JSON.stringify(h.view())).not.toContain(approved.approvalDigest);
  h.cancel();
});

it("6b rejects parent generation rollback without repeating a scoped read", async () => {
  const h = panelHarness();
  h.reply(h.snapshot(2), h.page(h.detail));
  await h.reload();
  h.syncEnvironments([env, { ...h.pair[1], generation: 1 }]);
  expect(h.view().environments).toEqual(h.snapshot(2).environments);
  h.syncEnvironments([env, { ...h.pair[1], generation: 3 }]);
  expect(h.view().environments).toEqual(h.snapshot(3).environments);
  expect(h.fetcher).toHaveBeenCalledTimes(2);
  h.cancel();
});

const historyPage = {
  releases: Array.from({ length: 25 }, (_, i) => ({
    ...release, id: `history-${34 - i}`, releaseNumber: 34 - i, jobId: null,
  })),
  nextCursor: "MTA",
};
const stagedPair: [CardEnvironment, CardEnvironment] = [bothReady[0], { ...staged, generation: 8 }];

it("6b resolves a newly staged off-page preview exactly as fresh setup without paging", async () => {
  const invalidate = vi.fn();
  const freshInvalidate = vi.fn();
  const updated = inspector(bothReady, undefined, invalidate);
  const fresh = inspector(stagedPair, undefined, freshInvalidate);
  try {
    updated.reply(historyPage, approved);
    await updated.more();
    await updated.syncEnvironments(stagedPair);
    fresh.reply(historyPage, approved);
    await fresh.more();
    expect(updated.view().current).toEqual(fresh.view().current);
    for (const h of [updated, fresh]) {
      const v = h.view();
      const environments = v.environments ?? h.pair;
      expect(environments).toEqual(stagedPair);
      expect(v.current).toEqual([expect.objectContaining({ id: "r", releaseNumber: 8 })]);
      expect(v.rows).toEqual(fresh.view().rows);
      expect(v.rows).toHaveLength(25);
      expect(v.cursor).toBe("MTA");
      expect(v.resolving).toBe(false);
      expect(v.lookupError).toBeUndefined();
      const launch = launcher();
      await launch.run({ session, siteId: scope.siteId, environments, releases: [...v.rows, ...v.current] });
      expect(launch.fetcher).toHaveBeenCalledTimes(1);
      const [url, init] = launch.fetcher.mock.calls[0];
      expect(String(url)).toMatch(/\/releases\/r\/preview-access$/);
      expect(init).toMatchObject({ method: "POST", body: JSON.stringify({ expectedPreviewGeneration: 8 }) });
      expect(launch.submit).toHaveBeenCalledTimes(1);
      launch.clean();
      await h.syncEnvironments([...stagedPair]);
      await h.syncEnvironments([bothReady[0], { ...staged, generation: 9 }]);
      expect(h.view().current).toEqual(v.current);
      await h.syncEnvironments([bothReady[0], { ...staged, generation: 10, currentReleaseId: "history-34" }]);
      expect(h.view().current).toEqual([]);
      expect(h.fetcher.mock.calls.map(([url]) => String(url))).toEqual([
        expect.stringMatching(/\/releases$/), expect.stringMatching(/\/releases\/r$/),
      ]);
    }
    expect(invalidate).not.toHaveBeenCalled();
    expect(freshInvalidate).not.toHaveBeenCalled();
  } finally {
    updated.cancel();
    fresh.cancel();
  }
});

it.each([
  ["replace", "success"], ["replace", "error"], ["cancel", "success"], ["cancel", "error"],
])("6b preserves history and drawer on %s with late preview %s", async (mode, outcome) => {
  vi.useFakeTimers();
  const invalidate = vi.fn();
  const h = inspector(bothReady, undefined, invalidate);
  try {
    h.reply(historyPage, delta, { ...approved, id: "history-34", releaseNumber: 34, jobId: null });
    await h.more();
    await h.open("history-34");
    const { rows, drawer, staleIds } = h.view();
    expect(drawer?.detail?.id).toBe("history-34");
    expect(drawer?.diff).toBeDefined();
    const late = deferred<Response>();
    h.fetcher.mockReturnValueOnce(late.promise);
    const pending = h.syncEnvironments(stagedPair);
    h.syncEnvironments([bothReady[0], { ...staged, generation: 9 }]);
    expect(h.fetcher).toHaveBeenCalledTimes(4);
    const signal = h.fetcher.mock.calls[3][1]?.signal;
    const v = h.view();
    expect(v.resolving).toBe(true);
    const launch = launcher();
    await launch.run({ session, siteId: scope.siteId, environments: v.environments!, releases: [...v.rows, ...v.current] });
    expect(launch.fetcher).not.toHaveBeenCalled();
    launch.clean();
    if (mode === "replace") {
      h.reply({ ...approved, id: "second" });
      await h.syncEnvironments([bothReady[0], { ...staged, generation: 10, currentReleaseId: "second" }]);
      expect(h.view().current.map(row => row.id)).toEqual(["second"]);
      expect(h.view().resolving).toBe(false);
    } else {
      h.cancel();
      expect(vi.getTimerCount()).toBe(0);
    }
    expect(signal?.aborted).toBe(true);
    const count = h.update.mock.calls.length;
    if (outcome === "success") late.resolve(Response.json(approved));
    else late.reject(new Error("late"));
    await pending;
    expect(h.update).toHaveBeenCalledTimes(count);
    expect(h.view().lookupError).toBeUndefined();
    expect(h.view().drawer).toBe(drawer);
    expect(h.view().rows).toBe(rows);
    expect(h.view().staleIds).toBe(staleIds);
    expect(h.view().cursor).toBe("MTA");
    expect(h.fetcher).toHaveBeenCalledTimes(mode === "replace" ? 5 : 4);
    expect(invalidate).not.toHaveBeenCalled();
  } finally {
    h.cancel();
  }
});

it.each(["success", "error"])("6b retires a paged preview lookup before late %s", async outcome => {
  const invalidate = vi.fn();
  const h = inspector(bothReady, undefined, invalidate);
  const launch = launcher();
  try {
    h.reply(historyPage);
    await h.more();
    expect(h.view().rows).toHaveLength(25);
    expect(h.view().cursor).toBe("MTA");
    const late = deferred<Response>();
    h.fetcher.mockReturnValueOnce(late.promise);
    const pending = h.syncEnvironments(stagedPair);
    expect(h.view().resolving).toBe(true);
    const ninth = { ...release, id: "history-9", releaseNumber: 9, jobId: null };
    h.reply({ releases: [ninth, release], nextCursor: null });
    await h.more();
    const page = h.view();
    const count = h.update.mock.calls.length;
    const signal = h.fetcher.mock.calls[1][1]?.signal;
    expect.soft(signal?.aborted).toBe(true);
    expect.soft(page.resolving).toBe(false);
    expect(page.busy).toBe(false);
    expect(page.lookupError).toBeUndefined();

    if (outcome === "success") late.resolve(Response.json(approved));
    else late.reject(new Error("late"));
    await pending;
    expect.soft(h.update).toHaveBeenCalledTimes(count);
    const v = h.view();
    expect.soft(v.lookupError).toBeUndefined();
    expect(v.rows).toHaveLength(27);
    expect(v.rows.map(row => row.id)).toEqual([...historyPage.releases.map(row => row.id), "history-9", "r"]);
    expect(v.rows.at(-1)).toMatchObject({ id: "r", releaseNumber: 8 });
    expect(v.current).toEqual([]);
    expect(v.cursor).toBeNull();
    const environments = v.environments!;
    expect(environments).toEqual(stagedPair);
    await launch.run({ session, siteId: scope.siteId, environments, releases: [...v.rows, ...v.current] });
    expect(launch.fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = launch.fetcher.mock.calls[0];
    expect(String(url)).toMatch(/\/releases\/r\/preview-access$/);
    expect(init).toMatchObject({ method: "POST", body: JSON.stringify({ expectedPreviewGeneration: 8 }) });
    expect(launch.submit).toHaveBeenCalledTimes(1);
    const html = renderToStaticMarkup(createElement(InspectionView, { environments, view: v, actions: h }));
    expect(html).toContain("私密预览 v8");
    expect(html).not.toContain("正在查询当前版本…");
    expect(html).not.toContain(HOSTED_FALLBACK_ERROR_COPY);
    expect(h.fetcher.mock.calls.map(([url]) => String(url))).toEqual([
      expect.stringMatching(/\/releases$/), expect.stringMatching(/\/releases\/r$/), expect.stringContaining("cursor=MTA"),
    ]);
    expect(invalidate).not.toHaveBeenCalled();
  } finally {
    h.cancel();
    launch.clean();
  }
});

const offPageProduction = { ...approved, id: "prod-offpage", releaseNumber: 7 };

async function startPagingLookups(withProduction: boolean) {
  const invalidate = vi.fn();
  const h = inspector(bothReady, undefined, invalidate);
  h.reply(historyPage);
  await h.more();
  expect(h.view().rows).toHaveLength(25);
  expect(h.view().cursor).toBe("MTA");
  const production = deferred<Response>();
  const preview = deferred<Response>();
  const page = deferred<Response>();
  const environments: typeof stagedPair = withProduction ? [
    { ...bothReady[0], status: "live", currentReleaseId: offPageProduction.id, generation: bothReady[0].generation + 1 },
    stagedPair[1],
  ] : stagedPair;
  if (withProduction) h.fetcher.mockReturnValueOnce(production.promise);
  h.fetcher.mockReturnValueOnce(preview.promise).mockReturnValueOnce(page.promise);
  const sync = h.syncEnvironments(environments);
  const paging = h.more();
  expect(h.view()).toMatchObject({ busy: true, resolving: true });
  expect(h.view().lookupError).toBeUndefined();
  async function acceptPage() {
    const ninth = { ...release, id: "history-9", releaseNumber: 9, jobId: null };
    page.resolve(Response.json({ releases: [ninth, release], nextCursor: null }));
    await paging;
    expect(h.view()).toMatchObject({ cursor: null, busy: false });
    expect(h.view().rows.map(row => row.id)).toEqual([...historyPage.releases.map(row => row.id), "history-9", "r"]);
    expect(h.view().rows.at(-1)).toMatchObject({ id: "r", releaseNumber: 8 });
    expect(h.fetcher.mock.calls.map(([url]) => String(url))).toEqual([
      expect.stringMatching(/\/releases$/),
      ...(withProduction ? [expect.stringMatching(/\/releases\/prod-offpage$/)] : []),
      expect.stringMatching(/\/releases\/r$/), expect.stringContaining("cursor=MTA"),
    ]);
  }
  return { h, production, preview, sync, acceptPage, environments, invalidate, withProduction };
}

async function verifyPagedPreview(race: Awaited<ReturnType<typeof startPagingLookups>>) {
  const { h, environments, invalidate, withProduction } = race;
  const v = h.view();
  expect(v.rows).toHaveLength(27);
  expect(v.cursor).toBeNull();
  expect(v.resolving).toBe(false);
  expect(v.lookupError).toBeUndefined();
  expect(v.current.map(row => [row.id, row.releaseNumber])).toEqual(withProduction ? [["prod-offpage", 7]] : []);
  expect(v.environments).toEqual(environments);
  expect(h.fetcher).toHaveBeenCalledTimes(withProduction ? 4 : 3);
  expect(invalidate).not.toHaveBeenCalled();
  const html = renderToStaticMarkup(createElement(InspectionView, { environments, view: v, actions: h }));
  expect(html).toContain("私密预览 v8");
  expect(html).not.toContain(HOSTED_FALLBACK_ERROR_COPY);
  expect(html).not.toContain("正在查询当前版本…");
  expect(html).not.toContain("加载更多");
  const launch = launcher();
  try {
    await launch.run({ session, siteId: scope.siteId, environments, releases: [...v.rows, ...v.current] });
    expect(launch.fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = launch.fetcher.mock.calls[0];
    expect(String(url)).toMatch(/\/releases\/r\/preview-access$/);
    expect(init).toMatchObject({ method: "POST", body: JSON.stringify({ expectedPreviewGeneration: 8 }) });
    expect(launch.submit).toHaveBeenCalledTimes(1);
  } finally {
    launch.clean();
  }
}

it.each(["success", "error"])("6b keeps production pending through late preview %s", async outcome => {
  const race = await startPagingLookups(true);
  const { h, preview, production, sync, acceptPage } = race;
  try {
    const prodSignal = h.fetcher.mock.calls[1][1]?.signal;
    const previewSignal = h.fetcher.mock.calls[2][1]?.signal;
    expect(previewSignal?.aborted).toBe(false);
    await acceptPage();
    expect(previewSignal?.aborted).toBe(true);
    expect(prodSignal?.aborted).toBe(false);
    expect(h.view().resolving).toBe(true);
    const count = h.update.mock.calls.length;
    if (outcome === "success") preview.resolve(Response.json(approved));
    else preview.reject(new Error("late"));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(h.update).toHaveBeenCalledTimes(count);
    expect(prodSignal?.aborted).toBe(false);
    production.resolve(Response.json(offPageProduction));
    await sync;
    await verifyPagedPreview(race);
  } finally {
    h.cancel();
  }
});

it.each([false, true])("6b clears a preview failure covered by the final page (production pending: %s)", async withProduction => {
  const race = await startPagingLookups(withProduction);
  const { h, preview, production, sync, acceptPage } = race;
  try {
    preview.reject(new Error("preview failed"));
    if (withProduction) await vi.waitFor(() => expect(h.view().lookupError).toBe(HOSTED_FALLBACK_ERROR_COPY));
    else await sync;
    expect(h.view()).toMatchObject({ busy: true, lookupError: HOSTED_FALLBACK_ERROR_COPY });
    await acceptPage();
    expect.soft(h.view().lookupError).toBeUndefined();
    expect(h.view().resolving).toBe(withProduction);
    if (withProduction) {
      expect(h.fetcher.mock.calls[1][1]?.signal?.aborted).toBe(false);
      production.resolve(Response.json(offPageProduction));
      await sync;
    }
    await verifyPagedPreview(race);
  } finally {
    h.cancel();
  }
});

it("6b preserves a failed production lookup absent from the final page", async () => {
  const { h, production, preview, sync, acceptPage, environments, invalidate } = await startPagingLookups(true);
  try {
    production.reject(new Error("production failed"));
    await vi.waitFor(() => expect(h.view().lookupError).toBe(HOSTED_FALLBACK_ERROR_COPY));
    expect(h.view().busy).toBe(true);
    await acceptPage();
    expect(h.view().lookupError).toBe(HOSTED_FALLBACK_ERROR_COPY);
    expect(h.fetcher.mock.calls[2][1]?.signal?.aborted).toBe(true);
    preview.resolve(Response.json(approved));
    await sync;
    const view = h.view();
    expect(view).toMatchObject({ current: [], resolving: false, lookupError: HOSTED_FALLBACK_ERROR_COPY });
    expect(renderToStaticMarkup(createElement(InspectionView, { environments, view, actions: h }))).toContain(HOSTED_FALLBACK_ERROR_COPY);
    expect(h.fetcher).toHaveBeenCalledTimes(4);
    expect(invalidate).not.toHaveBeenCalled();
  } finally {
    h.cancel();
  }
});

it.each(["production", "preview"] as const)("6b keeps only the uncovered production failure when %s fails first", async first => {
  const { h, production, preview, sync, acceptPage, environments, invalidate } = await startPagingLookups(true);
  try {
    const prodCopy = formatHostedError("RELEASE_NOT_FOUND");
    const previewCopy = formatHostedError("RATE_LIMITED");
    const fail = {
      production: () => production.resolve(Response.json({ error: { code: "RELEASE_NOT_FOUND", message: "missing" } }, { status: 404 })),
      preview: () => preview.resolve(Response.json({ error: { code: "RATE_LIMITED", message: "slow" } }, { status: 429 })),
    };
    const productionFirst = first === "production";
    fail[first]();
    await vi.waitFor(() => expect(h.view().lookupError).toBe(productionFirst ? prodCopy : previewCopy));
    expect(h.view()).toMatchObject({ busy: true, resolving: true, cursor: "MTA" });
    fail[productionFirst ? "preview" : "production"]();
    await sync;
    await acceptPage();

    const view = h.view();
    expect(view.rows).toHaveLength(27);
    expect(view.rows.some(row => row.id === offPageProduction.id)).toBe(false);
    expect(view).toMatchObject({ current: [], cursor: null, busy: false, resolving: false });
    expect.soft(view.lookupError).toBe(prodCopy);
    expect(view.environments).toEqual(environments);
    expect(h.fetcher).toHaveBeenCalledTimes(4);
    expect(invalidate).not.toHaveBeenCalled();
    const html = renderToStaticMarkup(createElement(InspectionView, { environments, view, actions: h }));
    expect.soft(html).toContain(renderToStaticMarkup(createElement("p", { role: "status" }, prodCopy)));
    expect.soft(html).not.toContain(previewCopy);
    expect(html).toContain("私密预览 v8");
    expect(html).not.toContain(HOSTED_FALLBACK_ERROR_COPY);
    expect(html).not.toContain("正在查询当前版本…");
    expect(html).not.toContain("加载更多");
  } finally {
    h.cancel();
  }
});

import { originFetch } from "../HostedPublishingPanel";

const bench = "https://studio.example.org:8443";
const trust = {
  api: "https://api.example.org", workbench: bench,
  domains: [{ ...candidate, id: staged.activeDomainBindingId!, hostname: staged.primaryHostname!,
    isPrimary: true, proofReady: true, dnsVerified: true, status: "ready" as const }],
};

it("A1 checks the exact origin on both upload cycles and capture", async () => {
  vi.stubGlobal("window", { location: { origin: bench } });
  try {
    const h = mediaHarness();
    h.success(1);
    h.success(2);
    await h.run("start");
    await h.run("accept");
    const root = "/api/v1/tenants/tenant/sites/site/hosting/";
    const paths = ["assets", "jobs/j1", "assets/u1", "assets", "jobs/j2", "assets/u2", "releases"];
    expect(h.fetcher.mock.calls.map(([url, init]) => [url, init?.redirect]))
      .toEqual(paths.map(path => [bench + root + path, "error"]));
    const send = vi.fn<typeof fetch>();
    for (const path of paths) {
      for (const wrong of ["//other.example.org", "https://user@studio.example.org:8443",
        "http://studio.example.org:8443", "https://other.example.org:8443", "https://studio.example.org"]) {
        await expect(originFetch(bench, send)(wrong + root + path)).rejects.toThrow();
      }
    }
    expect(send).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([
  { api: "https://preview.example.org:8443" }, { workbench: "http://preview.example.org" },
  { domains: [...trust.domains, { ...trust.domains[0], environment: "production",
    hostname: staged.primaryHostname + "." }] },
  { domains: [] }, ...[{ dnsVerified: false }, { isPrimary: false }, { status: "failed" }, { kind: "platform" },
    { proofReady: false }, { domainGeneration: 4 }, { environment: "production" }]
    .map(change => ({ domains: [{ ...trust.domains[0], ...change }] })),
])("A2 denies unsafe preview %#", async change => {
  const h = launcher();
  await h.run({ ...launchScope, trust: { ...trust, ...change } } as LaunchScope);
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.createElement).not.toHaveBeenCalled();
  h.clean();
});

it.each(["success", "submit", "form", "body", "cancel", "timeout", "expiry"])(
  "A3-A6 clears synchronously and on first microtask, retries once after %s", async mode => {
    const h = launcher();
    const start = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(start);
    const sentinels = new Map(["localStorage", "sessionStorage", "indexedDB", "cookie"].map(key => [key, "seed"]));
    const writes = vi.fn();
    vi.stubGlobal("document", Object.create(document));
    for (const key of sentinels.keys()) {
      const target = key === "cookie" ? document : globalThis;
      const descriptor = Object.getOwnPropertyDescriptor(key === "cookie" ? Object.getPrototypeOf(document) : target, key)!;
      Object.defineProperty(target, key, { ...descriptor, set(value) {
        writes();
        sentinels.set(key, String(value));
      } });
    }
    const first = deferred<Response>();
    const next = "B".repeat(43);
    h.fetcher.mockReturnValueOnce(first.promise).mockResolvedValueOnce(Response.json({ token: next }, { status: 201 }));
    const sent: string[] = [];
    const observed: string[] = [];
    const snapshots: boolean[] = [];
    const completion: boolean[] = [];
    const updated = h.update;
    updated.mockImplementation(state => { if (!state.busy) completion.push(clean()); });
    const clean = () => h.input.value === "" && !connected && !child;
    const observe = () => {
      observed.push(h.input.value);
      queueMicrotask(() => snapshots.push(clean()));
    };
    let connected = false;
    let child = false;
    Object.defineProperties(h.form, {
      isConnected: { get: () => connected }, contains: { value: () => child },
    });
    Object.assign(h.input, { remove: () => { child = false; } });
    h.form.remove.mockImplementation(() => { connected = false; return true; });
    h.form.append.mockImplementation(() => {
      child = true;
      if (mode === "form" && !observed.length) { observe(); throw new Error(); }
    });
    document.body.append = () => {
      connected = true;
      if (mode === "body" && !observed.length) { observe(); throw new Error(); }
    };
    h.form.submit = () => {
      expect(connected && child).toBe(true);
      observe();
      sent.push(h.input.value);
      if (mode === "submit" && sent.length === 1) throw new Error();
    };
    const secure = { ...launchScope, trust };
    const firstScope = mode === "expiry" ? { ...secure, trust: { ...trust,
      domains: [{ ...trust.domains[0], expiresAt: new Date(start + 5000).toISOString() }] } } : secure;
    try {
      const pending = h.run(firstScope);
      if (mode === "cancel") h.sync({ ...secure, siteId: "different" });
      clock.mockReturnValue(start + (mode === "timeout" ? 60000 : 59999));
      first.resolve(issued());
      await pending;
      expect(clean()).toBe(true);
      expect(h.fetcher).toHaveBeenCalledTimes(1);
      if (["cancel", "timeout", "expiry"].includes(mode)) {
        expect(h.createElement).not.toHaveBeenCalled();
        expect(await Promise.resolve().then(clean)).toBe(true);
        if (mode !== "cancel") expect(h.html()).toContain("已过期");
      } else {
        expect(snapshots).toEqual([true]);
        expect(observed[0] === synthetic).toBe(true);
      }
      expect(sent.length).toBe(["success", "submit"].includes(mode) ? 1 : 0);
      await h.run(secure);
      expect(h.fetcher).toHaveBeenCalledTimes(2);
      expect(sent.at(-1) === next && sent.at(-1) !== synthetic).toBe(true);
      if (sent.length === 2) expect(sent[1] !== sent[0]).toBe(true);
      expect(snapshots.every(Boolean)).toBe(true);
      expect(completion.length).toBeGreaterThanOrEqual(2);
      expect(completion.every(Boolean)).toBe(true);
      expect(writes).not.toHaveBeenCalled();
      expect([...sentinels.values()]).toEqual(Array(4).fill("seed"));
      expect(clean()).toBe(true);
      h.clean();
    } finally {
      clock.mockRestore();
      h.cancel();
      vi.unstubAllGlobals();
    }
  });

import { PrivatePreview } from "../HostedPublishingPanel";
import { HostedDisclosure } from "../features";
import { cloudRequestGuard, siteRequestFence } from "./cloudRequestGuard";
import { viewSchema } from "./model";
import * as React from "react";

vi.mock("react", async original => ({ ...await original<typeof React>() }));

it("A2 disables private preview without browser trust", async () => {
  const h = launcher();
  vi.stubGlobal("window", { location: { origin: bench } });
  expect(renderToStaticMarkup(createElement(PrivatePreview, launchScope))).toMatch(/<button[^>]*disabled/);
  await h.run();
  expect(h.fetcher).not.toHaveBeenCalled();
  expect(h.createElement).not.toHaveBeenCalled();
  h.clean();
});

it("keeps six views and gates hosting on visible, non-archived cloud access", async () => {
  expect(viewSchema.options).toEqual(["overview", "products", "site", "automations", "tasks", "cloud"]);
  const fsModule = "node:fs";
  const { readFileSync } = await import(/* @vite-ignore */ fsModule);
  const source = (file: string): string => readFileSync(new URL("../" + file, import.meta.url), "utf8").replaceAll("\r", "");
  expect(source("features.tsx").includes("cloudSession && activeSite && !activeSite.archived && !directoryDenied && activeVisible && activeCaps && (\n        <HostedDisclosure key={JSON.stringify([cloudSession.user.id, cloudSession.tenant.id, activeSite.id])}")).toBe(true);
  for (const file of ["features.tsx", "HostedPublishingPanel.tsx", "HostedDomainSection.tsx"]) {
    expect(source(file)).not.toMatch(/failureTasks|failure-tasks/);
  }
});

it("starts collapsed and preserves child tickets across mount and refresh only", () => {
  const fetcher = vi.fn<typeof fetch>(() => new Promise(() => {}));
  vi.stubGlobal("fetch", fetcher);
  cloudRequestGuard.noteSession(session);
  const props = { session, siteId: scope.siteId, editable: true, dirty: false, save: vi.fn(), discard: vi.fn() };
  const effects: React.EffectCallback[] = [];
  const unmounts: React.EffectCallback[] = [];
  const values: unknown[] = [];
  let index = 0;
  try {
    // Drive the render and commit phases separately in Node, without a browser.
    vi.spyOn(React, "useState").mockImplementation((initial?: unknown) => {
      const slot = index++;
      if (!(slot in values)) values[slot] = initial;
      return [values[slot], (next: unknown) => {
        values[slot] = typeof next === "function" ? next(values[slot]) : next;
      }];
    });
    vi.spyOn(React, "useEffect").mockImplementation(effect => { effects.push(effect); });
    vi.spyOn(React, "useInsertionEffect").mockImplementation((effect, deps) => {
      expect(deps).toEqual([]);
      unmounts.push(effect);
    });
    const render = () => {
      index = 0;
      const [toggle, panel] = HostedDisclosure(props).props.children;
      return { toggle, body: panel && panel.type(panel.props) };
    };
    const closed = render();
    expect(closed.toggle.props["aria-expanded"]).toBe(false);
    expect(closed.body).toBeFalsy();
    expect(effects).toHaveLength(0);
    expect(fetcher).not.toHaveBeenCalled();
    const before = siteRequestFence.begin();
    closed.toggle.props.onClick();
    const opened = render();
    expect(opened.body.props.children[0].type).toBe(HostedDomainSection);
    expect(siteRequestFence.isCurrent(before)).toBe(false);
    const begin = vi.spyOn(siteRequestFence, "begin");
    const domainNode = opened.body.props.children[0];
    domainNode.type(domainNode.props);
    const domain = begin.mock.results.at(-1)!.value;
    const cleanup = unmounts[0]();
    const stop = effects[0]();
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual(expect.arrayContaining([
      expect.stringContaining("/hosting/environments"), expect.stringContaining("/hosting/domains"),
    ]));
    expect(siteRequestFence.isCurrent(domain)).toBe(true);
    // Supply the loaded snapshot in the workspace's first state slot after the toggle.
    values[1] = { environments: [shop, staged], domains: trust.domains };
    effects.length = 0;
    const loaded = render();
    const panel = loaded.body.props.children.at(-1);
    expect(panel.type).toBe(HostedPublishingPanel);
    const inspection = panel.type(panel.props);
    begin.mockClear();
    inspection.type(inspection.props);
    const publishing = begin.mock.results.at(-1)!.value;
    const refresh = loaded.body.props.children.find((node: React.ReactElement) => node?.type === "button");
    expect(refresh.props.children).toBe("刷新托管信息");
    expect(refresh.props.disabled).toBe(false);
    refresh.props.onClick();
    props.session = { ...session };
    render();
    if (stop) stop();
    const stopRefresh = effects[1]();
    expect(unmounts).toHaveLength(3);
    for (const ticket of [domain, publishing]) expect(siteRequestFence.isCurrent(ticket)).toBe(true);
    if (stopRefresh) stopRefresh();
    opened.toggle.props.onClick();
    expect(render().body).toBeFalsy();
    if (cleanup) cleanup();
    expect(siteRequestFence.isCurrent(publishing)).toBe(false);
    siteRequestFence.noteScope(scope);
    const switched = siteRequestFence.begin();
    siteRequestFence.noteScope({ ...scope, siteId: "other" });
    expect(siteRequestFence.isCurrent(switched)).toBe(false);
    const renewed = siteRequestFence.begin();
    cloudRequestGuard.noteSession({ ...session, token: "rotated" });
    expect(siteRequestFence.isCurrent(renewed)).toBe(false);
  } finally {
    vi.restoreAllMocks();
    siteRequestFence.noteScope(null);
    cloudRequestGuard.noteSession(null);
  }
});
