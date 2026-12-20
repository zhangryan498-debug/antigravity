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
function inspector(pair = livePair) {
  const guard = new CloudRequestGuard(session);
  const fence = new SiteRequestFence(guard, scope);
  const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("private stack"));
  const update = vi.fn<(value: Snapshot) => void>();
  const actions = inspectionSetup(session, scope.siteId, pair, update, fence, fetcher);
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
  expect(h.view().current).toEqual([{ id: "other", releaseNumber: 2 }]);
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
  expect(h.view().current).toEqual([{ id: "other", releaseNumber: 3 }]);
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
  const run = (choice: "start" | "save" | "discard") => setup.run(choice, workspace, pair, session);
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
