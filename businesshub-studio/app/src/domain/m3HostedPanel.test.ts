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
