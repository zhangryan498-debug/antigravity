import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CloudSession } from "./domain/cloudClient";
import { hostedSite as createClient } from "./domain/cloudClient";
import { siteRequestFence, siteScopeKey, type SiteRequestFence } from "./domain/cloudRequestGuard";
import { HOSTED_ACTIVE_POLICY_VERSION } from "./domain/hostedPublishing";
import { formatHostedError } from "./p14ErrorCopy";
import { useId } from "react";
import { Icon, type IconName } from "./Icon";
import type { hostedSite } from "./domain/cloudClient";

type Client = ReturnType<typeof hostedSite>;
type Props = Awaited<ReturnType<Client["environments"]>> & {
  releases?: readonly Pick<Awaited<ReturnType<Client["releases"]>>["releases"][number], "id" | "releaseNumber">[];
};
type Environment = Props["environments"][number];
type Health = Environment["measuredHealth"];

const sources = {
  none: "无检测", pre_commit_probe: "发布前检测", post_commit_monitor: "发布后监测", domain_monitor: "域名监测",
};

function badge(label: string, icon: IconName, tone: "neutral" | "success" | "warning" | "danger") {
  return <span className={"status-chip status-" + tone} role="status"><Icon name={icon} size={12} />{label}</span>;
}

const environmentBadges = {
  empty: badge("尚未发布", "circle", "neutral"),
  live: badge("已上线", "globe", "success"),
  degraded: badge("运行异常", "alert", "danger"),
  unpublished: badge("已下线", "pause", "neutral"),
};
const healthBadges = {
  healthy: badge("运行正常", "check", "success"),
  stale: badge("检测已过期", "clock", "warning"),
  unobserved: badge("尚未检测", "circle", "warning"),
  degraded: badge("运行异常", "alert", "danger"),
  unknown: badge("状况未知", "help", "warning"),
};

function timestamp(value: string | null) {
  if (!value || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 19).replace("T", " ") + " 协调世界时" : null;
}

function healthCopy(health: Health, checked: string | null) {
  switch (health.status) {
    case "healthy": return checked ? "最近一次检测（" + checked + "）正常。" : "最近一次检测正常。";
    case "stale": return "检测结果已超过有效期，当前状况未确认。";
    case "unobserved": return "此环境没有线上版本，或还没有检测记录。";
    case "unknown": return "暂时无法判断运行状况，请稍后刷新。";
    case "degraded": {
      const detail = health.detailCode === "DOMAIN_PROOF_EXPIRED" ? "域名所有权证明已过期"
        : health.detailCode === "DOMAIN_DNS_MISMATCH" ? "域名解析记录不匹配" : "暂时无法确认具体原因";
      return "检测发现问题：" + detail + "。线上版本未被自动撤下。请稍后刷新。";
    }
  }
}

function EnvironmentCard({ env, releases }: { env: Environment; releases: Props["releases"] }) {
  const heading = useId();
  const preview = env.environment === "preview";
  const health = env.measuredHealth;
  const checked = timestamp(health.checkedAt);
  const release = releases?.find(item => item.id === env.currentReleaseId);
  const version = release && (env.status === "live" || env.status === "degraded") ? "v" + release.releaseNumber : null;
  const description = {
    empty: "此环境还没有任何版本。",
    live: preview ? "只用于审核前查看，不对公众开放。" : version ? "此环境正在对外提供 " + version + "。" : null,
    degraded: "线上版本仍在，但检测发现问题。请稍后刷新。",
    unpublished: "此环境已停止对外提供页面。",
  };

  return <section className="hosted-environment" aria-labelledby={heading}>
    <h3 id={heading}>{preview ? "预览环境" : "正式环境"}</h3>
    <div className="hosted-summary">{preview ? "私密预览" : "线上版本"} {version}{environmentBadges[env.status]}</div>
    {description[env.status] && <p>{description[env.status]}</p>}
    <div className="hosted-summary">运行状况{healthBadges[health.status]}</div>
    <p>{healthCopy(health, checked)}</p>
    <dl>
      <dt>检测来源</dt><dd>{sources[health.source]}</dd>
      <dt>检测时间</dt><dd>{checked ?? "—"}</dd>
      <dt>有效期至</dt><dd>{timestamp(health.freshUntil) ?? "—"}</dd>
      <dt>检测代次</dt><dd>{health.generationChecked ?? "—"}</dd>
    </dl>
  </section>;
}

type PanelScope = Omit<Scope, "session"> & { session: CloudSession | null };

export function HostedPublishingPanel(props: Props | PanelScope) {
  return "session" in props ? <HostedReleaseInspection {...props} /> : <EnvironmentCards {...props} />;
}

function EnvironmentCards({ environments: [a, b], releases }: Props) {
  const ordered = a.environment === "preview" ? [a, b] : [b, a];
  return <section className="hosted-environments" aria-label="托管发布">
    {ordered.map(env => <EnvironmentCard key={env.environment} env={env} releases={releases} />)}
  </section>;
}

type Row = Awaited<ReturnType<Client["releases"]>>["releases"][number];
type Detail = Awaited<ReturnType<Client["detail"]>>;
type Diff = Awaited<ReturnType<Client["diff"]>>;
type Job = Awaited<ReturnType<Client["job"]>>;
type ReviewRequest = Pick<ReviewScope, "session" | "siteId" | "row"> & { signal: AbortSignal };
type ReviewAuthority = Pick<ReviewScope, "previewVerified" | "canSubmit" | "canReview" | "approvers" | "otherPublisher">;
// Only a scoped provider can attest preview verification and effective site membership.
type ReviewSource = {
  resolve: (request: ReviewRequest) => Promise<{ request: ReviewRequest; authority: ReviewAuthority } | null>;
  workspace: () => void;
};

type Drawer = {
  review?: ReviewScope;
  id: string;
  detail?: Detail;
  detailError?: string;
  refresh?: "loading" | "stale" | "retrying";
  diff?: Diff;
  diffBusy: boolean;
  diffError?: string;
  job?: Job;
  jobBusy: boolean;
  jobError?: string;
};
type PreviewRow = Pick<Row, "id" | "releaseNumber" | "canonicalHost" | "previewOnlyHost" | "bundleKey" | "contentManifestSha256">;

type Inspection = {
  environments?: Props["environments"];
  rows: Row[];
  staleIds: string[];
  cursor?: string | null;
  busy: boolean;
  error?: string;
  current: PreviewRow[];
  resolving: boolean;
  lookupError?: string;
  drawer?: Drawer;
};

const initial: Inspection = { rows: [], staleIds: [], busy: false, current: [], resolving: false };

export function inspectionSetup(
  session: CloudSession, siteId: string, environments: Props["environments"],
  update: (value: Inspection) => void, fence: SiteRequestFence = siteRequestFence, fetchImpl?: typeof fetch,
  source?: ReviewSource, invalidate?: () => void,
) {
  const ticket = fence.begin();
  let disposed = false;
  let history = new AbortController();
  let retrySnapshot = false;
  let parentPair = environments;
  const watch = invalidate && setInterval(() => {
    if (!fence.isCurrent(ticket)) {
      cancel();
      invalidate();
    }
  }, 200);
  const current = () => !disposed && fence.isCurrent(ticket);
  let view = initial;
  const minimum = new Map<string, Pick<Detail, "version" | "status" | "bundleKey" | "contentManifestSha256">>();
  let productionGeneration = environments.find(e => e.environment === "production")?.generation;
  let sequence = 0;
  let jobSequence = 0;
  let selection: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function set(patch: Partial<Inspection>) {
    if (!current()) return;
    const drawer = patch.drawer;
    if (invalidate && drawer?.detail?.approvalDigest && (!drawer.review || drawer.refresh)) {
      const detail = { ...drawer.detail };
      delete detail.approvalDigest;
      patch.drawer = { ...drawer, detail };
    }
    view = { ...view, ...patch };
    update(view);
  }

  const lookups = new Map<string, AbortController>();

  const lookupFailures = new Map<string, string>();
  const lookupError = () => [...lookupFailures.values()].at(-1);

  function stopLookups() {
    lookupFailures.clear();
    for (const request of lookups.values()) request.abort();
    lookups.clear();
  }

  async function resolveVersions() {
    const ids = new Set(environments.map(env => env.currentReleaseId));
    const missing = [...ids].filter((id): id is string => id !== null && !view.rows.some(row => row.id === id) && !view.current.some(row => row.id === id));
    for (const [id, request] of lookups) {
      if (missing.includes(id)) continue;
      request.abort();
      lookups.delete(id);
    }
    // Every failed ID is either being retried or no longer missing.
    lookupFailures.clear();
    set({ resolving: missing.length > 0, lookupError: undefined });
    await Promise.all(missing.map(async id => {
      if (lookups.has(id)) return;
      const request = new AbortController();
      lookups.set(id, request);
      const { signal } = request;
      try {
        const row = await selectedClient(signal).detail(id);
        if (signal.aborted || view.rows.some(item => item.id === id)) return;
        if (row.id !== id) throw new Error();
        const { releaseNumber, canonicalHost, previewOnlyHost, bundleKey, contentManifestSha256 } = row;
        set({ current: [...view.current, { id, releaseNumber, canonicalHost, previewOnlyHost, bundleKey, contentManifestSha256 }] });
      } catch (error) {
        if (!signal.aborted) {
          lookupFailures.set(id, formatHostedError(error));
          set({ lookupError: lookupError() });
        }
      } finally {
        if (!signal.aborted) {
          request.abort();
          lookups.delete(id);
          if (!lookups.size) set({ resolving: false });
        }
      }
    }));
  }

  async function more() {
    if (!current() || view.busy) return;
    if (retrySnapshot) return reload();
    if (view.cursor === null) return;
    const { signal } = history;
    const client = selectedClient(signal);
    const needVersions = view.cursor === undefined || !!view.lookupError;
    set({ busy: true, error: undefined });
    try {
      const page = await client.releases({ cursor: view.cursor });
      if (!current() || signal.aborted) return;
      if (invalidate) remember(page.releases);
      const rows = new Map(view.rows.map(row => [row.id, row]));
      for (const row of page.releases) rows.set(row.id, row);
      for (const [id, request] of lookups) {
        if (!rows.has(id)) continue;
        request.abort();
        lookups.delete(id);
      }
      for (const id of lookupFailures.keys()) {
        if (rows.has(id)) lookupFailures.delete(id);
      }
      set({
        rows: [...rows.values()], cursor: page.nextCursor, resolving: lookups.size > 0,
        lookupError: lookupError(),
      });
    } catch (error) {
      if (signal.aborted) return;
      set({ error: formatHostedError(error) });
    }
    if (current() && needVersions) await resolveVersions();
    if (!signal.aborted) set({ busy: false });
  }

  function remember(rows: Row[]) {
    if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error();
    for (const row of rows) {
      const floor = minimum.get(row.id) ?? view.rows.find(previous => previous.id === row.id);
      if (floor && (row.version < floor.version || (row.version === floor.version && row.status !== floor.status) ||
          row.bundleKey !== floor.bundleKey || row.contentManifestSha256 !== floor.contentManifestSha256)) throw new Error();
    }
    for (const { id, version, status, bundleKey, contentManifestSha256 } of rows) {
      minimum.set(id, { version, status, bundleKey, contentManifestSha256 });
    }
  }

  function changedProduction(prior: Environment | undefined, next: Environment) {
    return prior && (prior.generation !== next.generation || prior.currentReleaseId !== next.currentReleaseId ||
      prior.primaryHostname !== next.primaryHostname || prior.primaryProofReady !== next.primaryProofReady);
  }

  // Replace a page and its environment pair together. Drawer polling owns a separate lifetime.
  async function reload(reinspect = false) {
    if (!current()) return;
    history.abort();
    stopLookups();
    history = new AbortController();
    const { signal } = history;
    const client = selectedClient(signal);
    const drawer = view.drawer;
    const target = selection;
    const refreshDrawer = reinspect || retrySnapshot || !!drawer?.refresh;
    retrySnapshot = false;
    if (drawer && refreshDrawer) {
      sequence++;
      set({ drawer: { ...drawer, review: undefined, refresh: drawer.refresh === "stale" ? "retrying" : "loading" } });
    }
    set({ busy: true, error: undefined, resolving: false, lookupError: undefined });
    try {
      const [pair, page] = await Promise.all([client.environments(), client.releases({})]);
      if (!current() || signal.aborted) return;
      const production = pair.environments.find(e => e.environment === "production");
      if (!production || production.generation < (productionGeneration ?? 0) ||
          pair.environments.some(e => e.generation < (environments.find(old => old.environment === e.environment)?.generation ?? 0))) {
        throw new Error();
      }
      remember(page.releases);
      productionGeneration = production.generation;
      environments = pair.environments;
      lookupFailures.clear();
      set({ environments, rows: page.releases, cursor: page.nextCursor, current: [], lookupError: undefined });
      const selected = view.drawer;
      const prior = selected?.review?.production;
      const changed = changedProduction(prior, production);
      const detail = selected?.detail;
      const newer = detail && (minimum.get(detail.id)?.version ?? 0) > detail.version;
      const reread = selected && selection && ((refreshDrawer && selection === target) || changed || newer)
        ? refresh(selection.signal, selected.id, false, pair) : undefined;
      await Promise.all([resolveVersions(), reread]);
    } catch (error) {
      if (!current() || signal.aborted) return;
      retrySnapshot = true;
      sequence++;
      const selected = view.drawer;
      set({ error: formatHostedError(error), drawer: selected && { ...selected, review: undefined, refresh: "stale" },
        staleIds: selected ? [...new Set([...view.staleIds, selected.id])] : view.staleIds });
    }
    if (!signal.aborted) set({ busy: false });
  }

  function stop() {
    selection?.abort();
    clearTimeout(timer);
  }

  function close() {
    stop();
    set({ drawer: undefined });
  }

  function patchDrawer(signal: AbortSignal, patch: Partial<Drawer>) {
    if (!signal.aborted && view.drawer) set({ drawer: { ...view.drawer, ...patch } });
  }

  function selectedClient(signal: AbortSignal) {
    return createClient(session, siteId, { signal, fence, fetchImpl });
  }

  async function changes() {
    const drawer = view.drawer;
    const signal = selection?.signal;
    if (!current() || !signal || signal.aborted || !drawer || drawer.diffBusy || drawer.diff?.nextCursor === null) return;
    patchDrawer(signal, { diffBusy: true, diffError: undefined });
    try {
      const page = await selectedClient(signal).diff(drawer.id, { cursor: drawer.diff?.nextCursor });
      const items = [...(drawer.diff?.items ?? []), ...page.items];
      patchDrawer(signal, { diffBusy: false, diff: { ...page, items } });
    } catch (error) {
      patchDrawer(signal, { diffBusy: false, diffError: formatHostedError(error) });
    }
  }

  async function compose(signal: AbortSignal, row: Detail, source: ReviewSource, pairSnapshot?: Props): Promise<ReviewScope | undefined> {
    const request = { session, siteId, row, signal };
    const snapshot = await source.resolve(request);
    if (!current() || signal.aborted) return;
    if (!snapshot) throw new Error();
    const facts = snapshot.authority;
    if (snapshot.request !== request || !facts || typeof source.workspace !== "function" ||
        [facts.previewVerified, facts.canSubmit, facts.canReview, facts.otherPublisher].some(v => typeof v !== "boolean") ||
        !Number.isSafeInteger(facts.approvers) || facts.approvers < (facts.canReview ? 1 : 0)) throw new Error();
    const selected = selectedClient(signal);
    const [pair, bindings] = await Promise.all([pairSnapshot ?? selected.environments(), selected.domains()]);
    const production = pair.environments.find(e => e.environment === "production");
    const primaries = bindings.domains.filter(d => d.environment === "production" && d.isPrimary);
    const primary = primaries[0];
    if (!production || primaries.length !== 1 || primary.hostname !== production.primaryHostname ||
        primary.proofReady !== production.primaryProofReady ||
        productionGeneration === undefined || production.generation < productionGeneration) throw new Error();
    return {
      ...facts, session, siteId, row, production, primary, workspace: source.workspace,
      refresh: status => {
        if (!current() || signal.aborted || view.drawer?.detail !== row) return;
        minimum.set(row.id, { version: row.version + 1, status,
          bundleKey: row.bundleKey, contentManifestSha256: row.contentManifestSha256 });
        return invalidate ? reload(true) : refresh(signal, row.id);
      },
    };
  }

  async function applyDetail(signal: AbortSignal, detail: Detail, order: number, snapshot?: Props) {
    if (!current() || signal.aborted || view.drawer?.id !== detail.id) return;
    if (order !== sequence) return;
    if (source || invalidate) remember([detail]);
    const changedJob = detail.jobId !== view.drawer.detail?.jobId;
    const jobState = changedJob ? { job: undefined, jobError: undefined, jobBusy: !!detail.jobId } : {};
    if (changedJob) {
      jobSequence++;
      clearTimeout(timer);
    }
    const provider = detail.kind === "standard" && !detail.previewOnlyHost && productionGeneration !== undefined &&
      ["draft", "awaiting_review", "approved"].includes(detail.status) ? source : undefined;
    const drawer = { ...view.drawer, ...jobState, detail, detailError: undefined, review: undefined };
    if (provider) {
      set({ drawer: { ...drawer, refresh: "loading" } });
    } else {
      reconcile(detail, { ...drawer, refresh: undefined });
    }
    await Promise.all([
      changedJob && detail.jobId ? poll(signal, detail.id, detail.jobId, jobSequence) : undefined,
      provider ? applyReview(signal, detail, provider, order, snapshot) : undefined,
    ]);
  }

  async function applyReview(signal: AbortSignal, detail: Detail, provider: ReviewSource, order: number, snapshot?: Props) {
    const review = await compose(signal, detail, provider, snapshot);
    if (!current() || signal.aborted || order !== sequence || view.drawer?.id !== detail.id) return;
    if (review) {
      if (review.production.generation < (productionGeneration ?? 0) || retrySnapshot) throw new Error();
      productionGeneration = review.production.generation;
    }
    if (invalidate) remember([detail]);
    reconcile(detail, { ...view.drawer, detail, review, refresh: undefined });
  }

  function reconcile(detail: Detail, drawer: Drawer) {
    const { approvalDigest, ...row } = detail;
    void approvalDigest;
    set({
      staleIds: view.staleIds.filter(id => id !== detail.id),
      rows: view.rows.map(previous => previous.id === detail.id ? row : previous),
      drawer,
    });
  }

  async function refresh(signal: AbortSignal, id: string, opening = false, snapshot?: Props) {
    if (!current() || signal.aborted || view.drawer?.id !== id) return;
    const order = ++sequence;
    if (!opening) patchDrawer(signal, { review: undefined, refresh: view.drawer.refresh === "stale" ? "retrying" : "loading" });
    try {
      const detail = await selectedClient(signal).detail(id);
      if (detail.id !== id) throw new Error();
      await applyDetail(signal, detail, order, snapshot);
    } catch (error) {
      if (!current() || order !== sequence || signal.aborted || view.drawer?.id !== id) return;
      if (opening && !view.drawer.detail && !source) return patchDrawer(signal, { detailError: formatHostedError(error) });
      set({ staleIds: [...view.staleIds.filter(previous => previous !== id), id],
        drawer: { ...view.drawer, refresh: "stale", detailError: view.drawer.detail ? undefined : formatHostedError(error) } });
    }
  }

  function retry() {
    if (selection && view.drawer?.refresh === "stale") return invalidate ? reload(true) : refresh(selection.signal, view.drawer.id);
  }

  async function poll(signal: AbortSignal, id: string, jobId: string, order: number) {
    const active = () => current() && !signal.aborted && order === jobSequence;
    if (!active()) return;
    try {
      const job = await selectedClient(signal).job(jobId);
      if (!active()) return;
      if (job.jobId !== jobId || job.targetId !== id) throw new Error();
      const jobBusy = job.status === "queued" || job.status === "running";
      patchDrawer(signal, { job, jobBusy });
      if (!jobBusy && view.drawer?.detail?.status === "publishing") return invalidate ? reload(true) : refresh(signal, id);
      if (jobBusy && active()) timer = setTimeout(() => void poll(signal, id, jobId, order), 2000);
    } catch (error) {
      if (!active()) return;
      patchDrawer(signal, { job: undefined, jobBusy: false, jobError: formatHostedError(error) });
    }
  }

  async function open(id: string) {
    if (!current()) return;
    stop();
    selection = new AbortController();
    const { signal } = selection;
    set({ drawer: { id, diffBusy: false, jobBusy: false } });
    await Promise.all([changes(), refresh(signal, id, true)]);
  }

  function syncEnvironments(next: Props["environments"]) {
    if (!current() || next === parentPair || JSON.stringify(next) === JSON.stringify(parentPair)) return;
    parentPair = next;
    const production = next.find(e => e.environment === "production");
    if (!production || production.generation < (productionGeneration ?? 0) ||
        next.some(e => e.generation < (environments.find(old => old.environment === e.environment)?.generation ?? 0))) return;
    productionGeneration = production.generation;
    const idsChanged = next.some(e => e.currentReleaseId !== environments.find(old => old.environment === e.environment)?.currentReleaseId);
    environments = next;
    const active = view.current.filter(row => next.some(e => e.currentReleaseId === row.id));
    set({ environments, current: active, lookupError: idsChanged ? undefined : view.lookupError });
    const prior = view.drawer?.review?.production;
    if (selection && view.drawer && changedProduction(prior, production)) {
      void refresh(selection.signal, view.drawer.id, false, { environments });
    }
    if (idsChanged) return resolveVersions();
  }

  function syncSource(next: ReviewSource | undefined) {
    if (source === next || !current()) return;
    source = next;
    if (selection && view.drawer) void refresh(selection.signal, view.drawer.id);
  }

  function cancel() {
    clearInterval(watch);
    disposed = true;
    history.abort();
    stopLookups();
    stop();
  }
  return { more, open, changes, close, retry, reload, syncSource, syncEnvironments, cancel };
}

type Actions = Pick<ReturnType<typeof inspectionSetup>, "open" | "more" | "close" | "changes" | "retry">;
type Labels = {
  member?: (id: string) => string | undefined;
  item?: (id: string) => string | undefined;
  omissionReason?: (id: string) => string | undefined;
};

const statuses = {
  draft: ["草稿", "pen", "neutral"], awaiting_review: ["待审核", "clock", "blue"],
  approved: ["已批准", "check-square", "purple"], publishing: ["发布中", "repeat", "blue"],
  published: ["已发布", "check", "teal"], failed: ["发布失败", "alert", "red"],
  rolled_back: ["已回滚", "undo", "amber"],
  queued: ["排队中", "clock", "blue"], running: ["进行中", "repeat", "blue"],
  succeeded: ["已完成", "check", "teal"], dead_letter: ["重试已耗尽", "alert", "red"],
} as const;
const stages = { preflight: "预检", stage: "准备", health_probe: "健康检测", commit: "提交", cache_retire: "清理缓存" };
const kinds = { site_config: "站点配置", theme: "主题", page: "页面", product: "商品", asset: "素材", sitemap: "站点地图", robots: "抓取规则" };
const changes = { added: "新增", modified: "修改", removed: "移除", unchanged: "未变" };

function Status({ value }: { value: keyof typeof statuses }) {
  const [label, icon, tone] = statuses[value];
  return <span className="status-chip" data-tone={tone} role="status">
    <Icon name={icon} size={12} />{label}
  </span>;
}

function Summary({ row, stale }: { row: Row; stale: boolean }) {
  const counts = row.diffSummary;
  const checks = row.preflight;
  return <>
    <div className="hosted-summary" aria-busy={!stale && row.status === "publishing"}>
      <strong>v{row.releaseNumber} · {row.kind === "standard" ? "常规版本" : "回滚版本"}</strong>
      {stale && <span>上次状态：</span>}<Status value={row.status} />
    </div>
    <ReleaseTarget previewOnly={row.previewOnlyHost} />
    <p>新增 {counts.added} · 修改 {counts.modified} · 移除 {counts.removed} · 未变 {counts.unchanged}</p>
    <p>预检 · 阻止发布 {checks.blockingCodes.length} · 未包含 {checks.omissions.length} · 提醒 {checks.warnings.length}</p>
  </>;
}

function Details({ row, labels, stale }: { row: Detail; labels: Labels; stale: boolean }) {
  const actors = [
    ["创建人", row.createdBy], ["提交人", row.submittedBy], ["批准人", row.approvedBy],
    ["退回人", row.rejectedBy], ["发布人", row.publishedBy],
  ] as const;
  return <>
    <Summary row={row} stale={stale} />
    <p>规范域名：{row.canonicalHost}</p>
    {row.status === "approved" && row.approvalDigest && <p>批准摘要：{row.approvalDigest}</p>}
    <dl>{actors.map(([role, id]) => <div key={role}>
      <dt>{role}</dt><dd>{id ? labels.member?.(id) ?? "成员姓名未提供" : "—"}</dd>
    </div>)}</dl>
    <h4>检查记录</h4>
    {!row.checks.length && <p>暂无检查记录。</p>}
    {row.checks.map((check, index) => <p key={index}>
      {stages[check.checkStage]} · 第 {check.attempt} 次 · {check.passed ? "通过" : "未通过"}
      {check.detailCode && ("：" + formatHostedError(check.detailCode))}
    </p>)}
  </>;
}

function Preflight({ diff, labels }: { diff: Detail["preflight"]; labels: Labels }) {
  return <>
    <h4>阻止发布的问题（{diff.blockingCodes.length}）</h4>
    {!diff.blockingCodes.length && <p>没有阻止发布的问题。</p>}
    {diff.blockingCodes.map((code, index) => {
      const copy = formatHostedError(code);
      const split = copy.indexOf("。") + 1;
      return <div key={index}>问题 {index + 1} — {copy.slice(0, split)}
        <details><summary>查看修复方法</summary>{copy.slice(split)}</details>
      </div>;
    })}
    <h4>未包含在此版本中的内容（{diff.omissions.length}）</h4>
    {!diff.omissions.length && <p>所有内容都已包含。</p>}
    {diff.omissions.map((id, index) => <p key={id}>
      {labels.item?.(id) ?? "商品 " + (index + 1)}：{labels.omissionReason?.(id) ?? "未提供原因"}。
    </p>)}
    <h4>发布前请留意（{diff.warnings.length}）</h4>
    {!diff.warnings.length && <p>没有需要留意的事项。</p>}
    {diff.warnings.map((code, index) => <p key={index}>
      {code === "EMPTY_CATALOG" ? "此版本没有商品。" : formatHostedError(code)}
    </p>)}
  </>;
}

function PageControl({ busy, error, more, load }: {
  busy: boolean; error?: string; more: boolean; load: () => void;
}) {
  return <>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">正在加载…</p>}
    {(more || error) && <button type="button" disabled={busy} aria-busy={busy} onClick={load}>
      {error ? "重新加载" : "加载更多"}
    </button>}
  </>;
}

function ReleaseDrawer({ drawer, actions, labels, rows, opener }: {
  drawer: Drawer; actions: Actions; labels: Labels; rows: Row[]; opener: HTMLButtonElement | null;
}) {
  const heading = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [opener]);
  const { detail, diff, job } = drawer;
  const pending = !detail && !drawer.detailError;
  const refreshing = drawer.refresh === "loading" || drawer.refresh === "retrying";
  const base = rows.find(row => row.id === diff?.baseReleaseId);
  return <dialog ref={ref} aria-modal="true" aria-labelledby={heading} onCancel={event => {
    event.preventDefault();
    actions.close();
  }}>
    <header><h3 id={heading}>版本详情</h3><button type="button" onClick={actions.close}>关闭</button></header>
    <section aria-label="版本信息" aria-busy={pending || refreshing}>
      {pending && <p role="status">正在加载版本详情…</p>}
      {drawer.detailError && <p role="alert">{drawer.detailError}</p>}
      {refreshing && <p role="status">正在刷新版本信息…</p>}
      {drawer.refresh === "stale" && <p role="alert">版本信息可能已过期，请刷新状态。</p>}
      {(drawer.refresh === "stale" || drawer.refresh === "retrying") &&
        <button type="button" disabled={refreshing} aria-busy={refreshing} onClick={actions.retry}>刷新状态</button>}
      {detail && <Details row={detail} labels={labels} stale={drawer.refresh === "stale" || drawer.refresh === "retrying"} />}
    </section>
    {drawer.review && !drawer.refresh && <HostedReleaseReview {...drawer.review} labels={labels} />}
    {detail?.jobId && <section aria-label="发布任务" aria-busy={drawer.jobBusy} aria-live="polite">
      <h4>发布任务</h4>
      {drawer.jobBusy && !job && <p>正在查询任务…</p>}
      {job && <Status value={job.status} />}
      {drawer.jobError && <p>{drawer.jobError}</p>}
      {(job?.status === "failed" || job?.status === "dead_letter") && <p>{formatHostedError(job.safeErrorCode)}</p>}
    </section>}
    <section aria-label="版本差异" aria-busy={drawer.diffBusy}>
      <h4>版本差异</h4>
      {diff && <>
        <p>对比基准：{base ? "v" + base.releaseNumber : diff.baseReleaseId ? "未加载的版本" : "无基础版本"}</p>
        {!diff.items.length && !diff.nextCursor && <p>没有差异。</p>}
        <ol>{diff.items.map(item => <li key={item.ordinal}>
          {kinds[item.itemKind]} · {labels.item?.(item.stableItemId) ?? "第 " + (item.ordinal + 1) + " 项"}
          {" · "}{changes[item.changeType]} · {item.outputPath ?? "—"}
        </li>)}</ol>
      </>}
      <PageControl busy={drawer.diffBusy} error={drawer.diffError} more={!!diff?.nextCursor} load={actions.changes} />
      {diff && <Preflight diff={diff} labels={labels} />}
    </section>
  </dialog>;
}

export function InspectionView({ environments, view, actions, labels = {} }: {
  environments: Props["environments"]; view: Inspection; actions: Actions; labels?: Labels;
}) {
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);
  return <>
    <div aria-busy={view.resolving}>
      <EnvironmentCards environments={environments} releases={[...view.rows, ...view.current]} />
      {view.resolving && <p role="status">正在查询当前版本…</p>}
      {view.lookupError && <p role="status">{view.lookupError}</p>}
    </div>
    <section className="hosted-inspection" aria-label="发布历史">
      <h3>发布历史</h3>
      <div aria-busy={view.busy}>
        {!view.busy && !view.error && !view.rows.length && <p>暂无发布版本。</p>}
        {view.rows.map(row => <article key={row.id}>
          <Summary row={row} stale={view.staleIds.includes(row.id)} />
          <button type="button" aria-haspopup="dialog" aria-label={"查看详情 v" + row.releaseNumber}
            onClick={event => { setOpener(event.currentTarget); void actions.open(row.id); }}>查看详情</button>
        </article>)}
        <PageControl busy={view.busy} error={view.error} more={!!view.cursor} load={actions.more} />
      </div>
      {view.drawer && <ReleaseDrawer drawer={view.drawer} actions={actions} labels={labels} rows={view.rows} opener={opener} />}
    </section>
  </>;
}

type Trust = { api: string; workbench: string; domains: Awaited<ReturnType<Client["domains"]>>["domains"] };
type Scope = { trust?: Trust; session: CloudSession; siteId: string; environments: Props["environments"]; labels?: Labels; workspace?: Workspace; reviewSource?: ReviewSource };

function ScopedInspection({ trust, session, siteId, environments, labels, workspace, reviewSource }: Scope) {
  const [view, setView] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const [seed] = useState({ session, environments });
  const resolve = reviewSource?.resolve;
  const navigate = reviewSource?.workspace;
  const source = useMemo(() => resolve && navigate ? { resolve, workspace: navigate } : undefined, [resolve, navigate]);
  const [initialSource] = useState(source);
  const setup = useRef<ReturnType<typeof inspectionSetup>>();
  const captured = useMemo(() => () => { void setup.current?.reload(); }, []);
  useLayoutEffect(() => {
    setView(initial);
    if (invalid) return;
    const active = inspectionSetup(seed.session, siteId, seed.environments, setView, siteRequestFence, undefined, initialSource,
      () => setInvalid(true));
    setup.current = active;
    void active.more();
    return active.cancel;
  }, [seed, siteId, initialSource, invalid]);
  useLayoutEffect(() => { setup.current?.syncSource(source); }, [source]);
  useLayoutEffect(() => { setup.current?.syncEnvironments(environments); }, [environments]);
  if (invalid) return null;
  const pair = view.environments ?? seed.environments;
  return <>
    {workspace && <ReleaseCapture session={session} siteId={siteId} environments={pair} workspace={workspace} captured={captured} />}
    <PrivatePreview trust={trust} session={session} siteId={siteId} environments={pair} releases={[...view.rows, ...view.current]} />
    <InspectionView environments={pair} labels={labels} view={view} actions={{
      retry: () => setup.current!.retry(), more: () => setup.current!.more(), changes: () => setup.current!.changes(),
      open: id => setup.current!.open(id), close: () => setup.current!.close(),
    }} />
  </>;
}

// Rotate the subtree on credential changes without putting credentials in React keys.
export function HostedReleaseInspection(props: PanelScope) {
  const { session, siteId } = props;
  const [identity, setIdentity] = useState({ token: session?.token, epoch: 0 });
  if (identity.token !== session?.token) {
    setIdentity({ token: session?.token, epoch: identity.epoch + 1 });
    return null;
  }
  if (!session || !siteId) return null;
  const scope = siteScopeKey({ accountId: session.user.id, tenantId: session.tenant.id, siteId });
  const ticket = siteRequestFence.begin();
  return <ScopedInspection {...props} session={session} key={[scope, identity.epoch, ticket.generation, ticket.siteGeneration].join(":")} />;
}

type Revisions = Pick<Parameters<Client["capture"]>[1], "expectedWorkspaceRevision" | "expectedSiteRevision">;
type MediaBatch = {
  scopeKey: string;
  siteName: string;
  images: readonly { productId: string; mediaRefId: string; file: File }[];
};
type Snapshot = Revisions & { media?: MediaBatch };
type Consent = { siteName: string; names: string[]; bytes: number };

function snapshot(saved: Snapshot): Snapshot {
  const media = saved.media;
  return { ...saved, media: media && { ...media, images: media.images.map(image => ({ ...image })) } };
}

// File contents are immutable. Even a replacement with the same name and size needs new consent.
function sameSnapshot(a: Snapshot, b: Snapshot) {
  return a.expectedWorkspaceRevision === b.expectedWorkspaceRevision && a.expectedSiteRevision === b.expectedSiteRevision
    && a.media?.scopeKey === b.media?.scopeKey && a.media?.siteName === b.media?.siteName
    && a.media?.images.length === b.media?.images.length && (!a.media || a.media.images.every((image, i) => {
      const other = b.media!.images[i];
      return image.file === other.file && image.productId === other.productId && image.mediaRefId === other.mediaRefId;
    }));
}

function pollDelay(signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const timer = setTimeout(done, 2000);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

export function originFetch(origin: string, send: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), origin);
    if (url.origin !== origin || url.username || url.password) throw new Error();
    return send(input instanceof Request ? input : url.href, { ...init, redirect: "error" });
  };
}

async function uploadImages(client: Client, images: MediaBatch["images"], sourceRevision: number,
  signal: AbortSignal, active: () => boolean) {
  const ids: string[] = [];
  const jobs = new Set<string>();
  const check = () => { if (!active()) throw new Error(); };
  for (const { file, productId, mediaRefId } of images) {
    check();
    const mime = file.type;
    if (mime !== "image/png" && mime !== "image/jpeg" && mime !== "image/webp") throw new Error();
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    const inputSha256 = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
    check();
    const { targetId, jobId } = await client.uploadAsset(crypto.randomUUID(), {
      consentConfirmed: true, productId, mediaRefId, sourceRevision, inputSha256,
    }, file, mime);
    if (ids.includes(targetId) || jobs.has(jobId) || targetId === jobId) throw new Error();
    jobs.add(jobId);
    for (;;) {
      check();
      const job = await client.job(jobId);
      if (job.jobId !== jobId || job.targetId !== targetId) throw new Error();
      if (job.status === "failed" || job.status === "dead_letter") throw { code: job.safeErrorCode };
      check();
      const asset = await client.asset(targetId);
      if (asset.productId !== productId || asset.mediaRefId !== mediaRefId || asset.inputSha256 !== inputSha256
        || asset.validationState === "rejected" || asset.validationState === "abandoned") {
        throw { code: "RELEASE_MEDIA_MISSING" };
      }
      if (asset.validationState === "verified" && job.status === "succeeded") break;
      check();
      await pollDelay(signal);
    }
    ids.push(targetId);
  }
  return ids;
}

type Workspace = {
  dirty: boolean;
  saved: Snapshot;
  save: (signal: AbortSignal) => Promise<Snapshot | false>;
  discard?: (signal: AbortSignal) => void | boolean | Promise<void | boolean>;
};
type CaptureState = {
  consent?: Consent;
  modal: boolean;
  busy: boolean;
  error?: string;
  result?: Pick<Awaited<ReturnType<Client["capture"]>>, "releaseNumber" | "previewOnlyHost">;
};
const idleCapture: CaptureState = { modal: false, busy: false };

function targets(environments: Props["environments"]) {
  const [a, b] = environments;
  const [preview, production] = a.environment === "preview" ? [a, b] : [b, a];
  return {
    ready: !!preview.primaryHostname && preview.primaryProofReady,
    previewOnly: !production.primaryHostname || !production.primaryProofReady,
    production,
  };
}

function ReleaseTarget({ previewOnly }: { previewOnly: boolean }) {
  return <>
    {previewOnly ? badge("仅限预览域名", "alert", "warning") : badge("正式域名", "globe", "neutral")}
    {previewOnly && <p>正式域名就绪并设为主域名前创建的版本只能用于预览：可以暂存到预览环境查看，但不能提交审核或发布，正式域名就绪后也不会改变。正式域名就绪并设为主域名后，请在工作区创建新版本，暂存到预览环境并通过预览验证后再提交审核。</p>}
  </>;
}

export function captureSetup(
  siteId: string, update: (state: CaptureState) => void,
  fence: SiteRequestFence = siteRequestFence, fetchImpl?: typeof fetch, captured?: () => void,
) {
  const ticket = fence.begin();
  let disposed = false;
  let state = idleCapture;
  let request: AbortController | undefined;
  const current = () => !disposed && fence.isCurrent(ticket);
  function set(next: CaptureState) {
    state = next;
    update(next);
  }
  let pending: (() => Promise<void>) | undefined;
  let matches: ((workspace: Workspace, session: CloudSession) => boolean) | undefined;
  function reset() {
    pending = undefined;
    matches = undefined;
    request?.abort();
    request = undefined;
  }
  function close() {
    reset();
    if (current()) set(state.consent ? { ...idleCapture,
      error: "暂不上传不等于移除图片引用。商品仍引用的图片未上传时，无法创建版本，并显示阻止项 RELEASE_MEDIA_MISSING。如不需要这些图片，请在工作区从商品中移除它们。",
    } : idleCapture);
  }
  function sync(workspace: Workspace, session: CloudSession) {
    if (!current() || (matches && !matches(workspace, session))) {
      reset();
      if (current()) set(idleCapture);
      return false;
    }
    return true;
  }

  async function run(
    choice: "start" | "save" | "discard" | "accept", workspace: Workspace,
    environments: Props["environments"], session: CloudSession,
  ) {
    const { ready, production } = targets(environments);
    if (!sync(workspace, session) || state.busy || !ready) return;
    if (choice === "accept") return pending?.();
    if (state.consent || state.modal !== (choice !== "start")) return;
    if (choice === "start" && workspace.dirty) {
      set({ modal: true, busy: false });
      return;
    }
    request = new AbortController();
    const { signal } = request;
    let observed = workspace;
    const active = () => !signal.aborted && sync(observed, session);
    set({ modal: state.modal, busy: true });
    const original = snapshot(workspace.saved);
    let revisions = original;
    try {
      if (choice === "save") {
        const saved = await workspace.save(signal);
        if (!saved) throw new Error();
        revisions = snapshot(saved);
      } else if (choice === "discard" && await workspace.discard?.(signal) === false) {
        throw new Error();
      }
    } catch {
      if (active()) set({ modal: true, busy: false, error: choice === "save"
        ? "保存失败。更改尚未保存。请重试、放弃更改或取消。"
        : "未能放弃更改。工作区尚未恢复到已保存的版本。请重试、保存更改或取消。" });
      return;
    }
    if (!active()) return;
    const scopeOf = (s: CloudSession) => siteScopeKey({ accountId: s.user.id, tenantId: s.tenant.id, siteId });
    const scope = scopeOf(session);
    const media = revisions.media;
    if ((original.media && !media) || (media && (media.scopeKey !== scope || !media.siteName.trim()
      || new Set(media.images.map(i => JSON.stringify([i.productId, i.mediaRefId]))).size !== media.images.length))) {
      set({ ...idleCapture, error: formatHostedError("RELEASE_MEDIA_MISSING") });
      return;
    }

    async function capture() {
      if (!active()) return;
      pending = undefined;
      if (state.consent) set({ ...state, busy: true });
      try {
        const client = createClient(session, siteId, { signal, fence,
          fetchImpl: typeof window === "undefined" ? fetchImpl : originFetch(window.location.origin, fetchImpl ?? fetch) });
        const { expectedWorkspaceRevision, expectedSiteRevision } = revisions;
        const assetUploadIds = media?.images.length ? await uploadImages(client, media.images,
          siteId === "site-default" ? expectedWorkspaceRevision : expectedSiteRevision, signal, active) : [];
        if (!active()) return;
        const { releaseNumber, previewOnlyHost } = await client.capture(crypto.randomUUID(), {
          expectedWorkspaceRevision, expectedSiteRevision,
          expectedBaseGeneration: production.generation,
          expectedBaseReleaseId: production.currentReleaseId,
          assetUploadIds,
        });
        if (active()) {
          set({ ...idleCapture, result: { releaseNumber, previewOnlyHost } });
          captured?.();
        }
      } catch (error) {
        if (active()) set({ ...idleCapture, error: formatHostedError(error) });
      } finally {
        if (!signal.aborted) reset();
      }
    }

    if (!media?.images.length) return capture();
    if (media.images.some(i => i.file.size > 5 * 1024 ** 2)
      || media.images.reduce((sum, i) => sum + i.file.size, 0) > 100 * 1024 ** 2) {
      set({ ...idleCapture, error: formatHostedError("PAYLOAD_TOO_LARGE") });
      return;
    }
    const token = session.token;
    let awaitingSave = choice === "save";
    let wasDirty = workspace.dirty;
    matches = (w, s) => {
      if (scopeOf(s) !== scope || s.token !== token || (!wasDirty && w.dirty)) return false;
      if (sameSnapshot(w.saved, revisions)) awaitingSave = false;
      else if (!awaitingSave || !sameSnapshot(w.saved, original)) return false;
      observed = w;
      wasDirty = w.dirty;
      return true;
    };
    if (!sync(workspace, session)) return;
    // The fence has no subscription. Abort even a stalled transport without waiting for its response.
    const watch = setInterval(() => sync(observed, session), 200);
    signal.addEventListener("abort", () => clearInterval(watch), { once: true });
    pending = capture;
    set({ modal: true, busy: false, consent: {
      siteName: media.siteName, names: media.images.map(i => i.file.name),
      bytes: media.images.reduce((sum, i) => sum + i.file.size, 0),
    } });
  }
  return { run, close, sync, cancel() { disposed = true; reset(); } };
}

function ConsentDetails({ consent }: { consent: Consent }) {
  const { siteName, names, bytes } = consent;
  const total = names.length + " 张图片，合计 " + bytes + " B";
  return <>
    <p>发布到预览或正式环境时，此站点商品中的图片需要上传到 Studio 托管存储，供访客查看。只有本站点会使用这些图片。</p>
    <p>Studio 托管存储中仅属于站点 {siteName} 的存储区，原始文件不公开。</p>
    <p>{total}：{names.join("、")}。</p>
    <h4>上传限制</h4>
    <ul>
      <li>每张图片不超过 5 MiB</li>
      <li>每个商品最多 5 张</li>
      <li>每个发布版本合计不超过 100 MiB</li>
      <li>每个租户合计不超过 1 GiB</li>
    </ul>
    <p>图片会随引用它们的发布版本一起保留：90 天内的发布版本、最近 10 个已发布版本和你固定的版本都会保留其图片。当前版本不会自动删除已上传的图片。</p>
    <p>本次同意只适用于站点 {siteName}，共 {total}。</p>
    <p>上传后，图片仍不包含在 JSON 备份中。</p>
  </>;
}

type CaptureActions = { run: (choice: "start" | "save" | "discard" | "accept") => void; close: () => void };

function ReleaseUnsavedModal({ state, actions, opener, ready }: {
  state: CaptureState; actions: CaptureActions; opener: HTMLButtonElement | null; ready: boolean;
}) {
  const heading = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [opener]);
  return <dialog ref={ref} className={state.consent ? "release-consent" : "release-unsaved"} aria-modal="true" aria-labelledby={heading}
    aria-busy={state.busy} onCancel={event => {
      event.preventDefault();
      actions.close();
    }} onClose={event => { if (!event.currentTarget.open) actions.close(); }}>
    {state.consent ? <>
      <h3 id={heading}>上传图片用于托管发布？</h3>
      <ConsentDetails consent={state.consent} />
      <div className="capture-actions">
        <button type="button" disabled={state.busy || !ready} onClick={() => actions.run("accept")}>同意并上传</button>
        <button type="button" onClick={actions.close}>暂不上传</button>
      </div>
    </> : <>
      <h3 id={heading}>工作区有未保存的更改</h3>
      <p>保存后创建版本，或放弃更改并使用上次保存的内容创建版本。</p>
      {state.error && <p role="alert">{state.error}</p>}
      {!ready && <p role="alert">{formatHostedError("PREVIEW_DOMAIN_NOT_READY")}</p>}
      <div className="capture-actions">
        <button type="button" disabled={state.busy || !ready} onClick={() => actions.run("save")}>保存并创建</button>
        <button type="button" disabled={state.busy || !ready} onClick={() => actions.run("discard")}>放弃更改并创建</button>
        <button type="button" onClick={actions.close}>取消</button>
      </div>
    </>}
  </dialog>;
}

export function CaptureView({ environments, state, actions }: {
  environments: Props["environments"]; state: CaptureState; actions: CaptureActions;
}) {
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);
  const { ready, previewOnly } = targets(environments);
  return <section className="hosted-inspection" aria-label="创建发布版本">
    <h3>创建发布版本</h3>
    {!ready ? <p>{formatHostedError("PREVIEW_DOMAIN_NOT_READY")}</p> : previewOnly && <>
      <p>预览环境有已就绪并设为主域名的域名后，即可创建版本并暂存到预览环境，不需要正式域名。</p>
      <p>正式环境还没有已就绪并设为主域名的域名时，创建的版本只能用于预览，之后也不能提交审核或发布。正式域名就绪并设为主域名后，请在工作区创建新版本，暂存到预览环境并通过预览验证，再提交审核。提交时正式域名也需要仍处于已就绪状态。</p>
    </>}
    <button type="button" disabled={state.busy || !ready} aria-busy={state.busy}
      onClick={event => { setOpener(event.currentTarget); actions.run("start"); }}>创建版本</button>
    {state.modal ? <ReleaseUnsavedModal key={state.consent ? "consent" : "unsaved"} state={state} opener={opener} actions={actions} ready={ready} />
      : state.error && <p role="alert">{state.error}</p>}
    {state.result && <div aria-live="polite">已创建版本 v{state.result.releaseNumber} <ReleaseTarget previewOnly={state.result.previewOnlyHost} /></div>}
  </section>;
}

function ReleaseCapture({ session, siteId, environments, workspace, captured }: Scope & { workspace: Workspace; captured: () => void }) {
  const [state, setState] = useState(idleCapture);
  const setup = useRef<ReturnType<typeof captureSetup>>();
  useLayoutEffect(() => {
    const active = captureSetup(siteId, setState, siteRequestFence, undefined, captured);
    setup.current = active;
    return active.cancel;
  }, [siteId, captured]);
  useLayoutEffect(() => { setup.current!.sync(workspace, session); });
  return <CaptureView environments={environments} state={state} actions={{
    run: choice => void setup.current!.run(choice, workspace, environments, session),
    close: () => setup.current!.close(),
  }} />;
}

type PreviewScope = Scope & { releases: PreviewRow[] };
type PreviewState = { busy: boolean; error?: string };

function previewTarget({ environments, releases, trust }: PreviewScope) {
  const preview = environments.find(e => e.environment === "preview");
  const production = environments.find(e => e.environment === "production");
  const row = releases.find(r => r.id === preview?.currentReleaseId);
  const host = preview?.primaryHostname;
  if (!preview || !Number.isSafeInteger(preview.generation) || preview.generation < 0 ||
      !production || !row || !host || preview.primaryProofReady !== true || preview.activeProofReady !== true ||
      preview.status === "empty" || preview.status === "unpublished" ||
      !preview.activeDomainBindingId || preview.activeDomainGeneration === null || host !== preview.activeHostname ||
      row.bundleKey !== preview.activeBundleKey || row.contentManifestSha256 !== preview.activeContentManifestSha256 ||
      [production.primaryHostname, production.activeHostname, row.previewOnlyHost ? null : row.canonicalHost]
        .some(name => name?.toLowerCase().replace(/\.$/, "") === host) ||
      host.length > 253 || !/^[a-z0-9.-]+$/.test(host) || !/\.[a-z][a-z0-9-]*$/.test(host) ||
      host.split(".").some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null;
  let expiry = Infinity;
  if (trust) {
    const primary = trust.domains.filter(d => d.environment === "preview" && d.isPrimary);
    const domain = primary[0];
    if (primary.length !== 1 || domain.kind !== "custom" || domain.status !== "ready" ||
        !domain.proofReady || !domain.dnsVerified || domain.hostname !== host ||
        domain.id !== preview.activeDomainBindingId || domain.domainGeneration !== preview.activeDomainGeneration ||
        trust.domains.some(d => d.environment === "production" && d.hostname.toLowerCase().replace(/\.$/, "") === host)) return null;
    try {
      for (const value of [trust.api, trust.workbench]) {
        const url = new URL(value);
        if (url.origin !== value || !["https:", "http:"].includes(url.protocol) ||
            url.hostname.replace(/\.$/, "") === host) return null;
      }
    } catch { return null; }
    if (domain.expiresAt !== null) expiry = Date.parse(domain.expiresAt);
  } else if (typeof window !== "undefined") return null;
  return { expiry, host, id: row.id, generation: preview.generation, binding: preview.activeDomainBindingId,
    domainGeneration: preview.activeDomainGeneration, bundle: row.bundleKey, manifest: row.contentManifestSha256 };
}

function submitPreview(host: string, token: string) {
  const form = document.createElement("form");
  const input = document.createElement("input");
  form.hidden = true;
  form.action = "https://" + host + "/__preview-access";
  form.method = "POST";
  form.enctype = "application/x-www-form-urlencoded";
  form.target = "_blank";
  form.rel = "noopener";
  input.type = "hidden";
  input.name = "token";
  try {
    input.value = token;
    form.append(input);
    document.body.append(form);
    form.submit();
  } finally {
    input.value = "";
    form.remove();
    input.remove?.();
  }
}

export function previewSetup(update: (state: PreviewState) => void, fence = siteRequestFence, fetchImpl?: typeof fetch) {
  let ticket = fence.begin();
  let disposed = false;
  let request: AbortController | undefined;
  let matches: ((next: PreviewScope) => boolean) | undefined;
  const current = () => !disposed && fence.isCurrent(ticket);
  function stop() {
    request?.abort();
    request = undefined;
    matches = undefined;
  }
  function sync(next: PreviewScope) {
    if (disposed) return;
    if (!current() || (matches && !matches(next))) {
      stop();
      ticket = fence.begin();
      update({ busy: false });
    }
  }
  async function run(scope: PreviewScope) {
    sync(scope);
    const target = previewTarget(scope);
    if (!current() || request || !target) return;
    if (!(target.expiry > Date.now())) {
      update({ busy: false, error: "预览授权已过期，请重新打开私密预览。" });
      return;
    }
    const { session, siteId } = scope;
    const { token, user: { id: userId }, tenant: { id: tenantId } } = session;
    matches = next => next.siteId === siteId && next.session.token === token &&
      next.session.user.id === userId && next.session.tenant.id === tenantId &&
      JSON.stringify(previewTarget(next)) === JSON.stringify(target);
    const controller = new AbortController();
    request = controller;
    const { signal } = controller;
    // Fence invalidation has no subscription. Check stalled requests as well as completed ones.
    const watch = setInterval(() => sync(scope), 200);
    signal.addEventListener("abort", () => clearInterval(watch), { once: true });
    update({ busy: true });
    let error: string | undefined;
    try {
      const client = createClient(session, siteId, { signal, fence, fetchImpl });
      const started = Date.now();
      const monotonic = performance.now();
      const grant = await client.previewAccess(target.id, { expectedPreviewGeneration: target.generation });
      if (signal.aborted) return;
      sync(scope);
      const now = Date.now();
      if (!(now >= started && now < Math.min(started + 60_000, target.expiry) &&
          performance.now() - monotonic < 60_000)) {
        error = "预览授权已过期，请重新打开私密预览。";
        return;
      }
      if (!signal.aborted) submitPreview(target.host, grant.token);
    } catch (reason) {
      if (!signal.aborted) sync(scope);
      error = formatHostedError(reason);
    } finally {
      clearInterval(watch);
      if (request === controller) {
        request = undefined;
        matches = undefined;
        if (current()) update({ busy: false, error });
      }
    }
  }
  return { run, sync, cancel() { disposed = true; stop(); } };
}

export function PrivatePreviewControl({ ready, state, launch }: {
  ready: boolean; state: PreviewState; launch: () => void;
}) {
  return <section className="hosted-inspection private-preview" aria-label="私密预览">
    <button type="button" disabled={!ready || state.busy} aria-busy={state.busy} onClick={launch}>打开私密预览</button>
    <p>{ready ? "将在新标签页中打开，仅限已登录并通过验证的站点成员查看。" : "请先确认预览域名已就绪，并将版本暂存到预览环境。"}</p>
    {state.error && <p role="alert">{state.error}</p>}
  </section>;
}

export function PrivatePreview(scope: PreviewScope) {
  const [state, setState] = useState<PreviewState>({ busy: false });
  const setup = useRef<ReturnType<typeof previewSetup>>();
  useLayoutEffect(() => {
    setState({ busy: false });
    const active = previewSetup(setState);
    setup.current = active;
    return active.cancel;
  }, [scope.session.token, scope.session.user.id, scope.session.tenant.id, scope.siteId]);
  useLayoutEffect(() => { setup.current!.sync(scope); });
  return <PrivatePreviewControl ready={(previewTarget(scope)?.expiry ?? 0) > Date.now()} state={state} launch={() => void setup.current!.run(scope)} />;
}

// Active members and historical preview verification are not part of the release DTO.
type ReviewScope = {
  labels?: Labels;
  session: CloudSession;
  siteId: string;
  row: Detail;
  production: Environment;
  primary: Pick<Awaited<ReturnType<Client["domains"]>>["domains"][number],
    "id" | "hostname" | "environment" | "isPrimary" | "proofReady" | "domainGeneration"> | null;
  previewVerified: boolean;
  canSubmit: boolean;
  canReview: boolean;
  approvers: number;
  otherPublisher: boolean;
  refresh: (status: Detail["status"]) => void;
  workspace: () => void;
};
type ReviewStep = "submit" | "approve" | "reject" | "stale";
type ReviewState = {
  step?: ReviewStep;
  busy: boolean;
  error?: string;
  invalid?: boolean;
  refreshRequired?: boolean;
};
const staleReviewCopy = {
  renewed: "批准后，此版本所用域名的所有权验证已续期，原审核不再有效。版本内容和域名都没有变化，请重新提交同一版本审核。",
  replaced: "批准后，此环境已更换为新域名，此版本不能再提交或发布。请在工作区用新域名创建新版本，暂存到预览环境并通过预览验证后再提交审核。",
  policy: "批准后，发布规则已更新，原审核不再有效。需要重新审核后才能发布。",
};

function reviewEligibility(s: ReviewScope) {
  const { row, production, primary, approvers } = s;
  const standard = row.kind === "standard" && !row.previewOnlyHost && row.canonicalDomainEnvironment === "production";
  const known = primary?.environment === "production" && primary.isPrimary &&
    production.environment === "production" && production.primaryHostname === primary.hostname;
  const same = known && primary.id === row.canonicalDomainBindingId && primary.hostname === row.canonicalHost;
  const stale: keyof typeof staleReviewCopy | null = !standard || row.status !== "approved" || !known ? null
    : !same ? "replaced"
    : row.approvedDomainGeneration !== null && row.approvedDomainGeneration !== primary.domainGeneration ? "renewed"
    : row.approvedPolicyVersion !== null && row.approvedPolicyVersion !== HOSTED_ACTIVE_POLICY_VERSION ? "policy" : null;
  const ready = standard && same && primary.proofReady && production.primaryProofReady &&
    Number.isSafeInteger(primary.domainGeneration) && primary.domainGeneration > 0 &&
    s.previewVerified && !row.preflight.blockingCodes.length;
  const self = [row.createdBy, row.submittedBy].includes(s.session.user.id);
  const review = standard && s.canReview && row.status === "awaiting_review";
  return {
    stale, review,
    submit: ready && s.canSubmit && (row.status === "draft" || !!stale),
    approve: ready && review && approvers > 0 && (!self || approvers === 1) &&
      production.generation === row.baseGeneration && production.currentReleaseId === row.baseReleaseId,
  };
}

function reviewIdentity(s: ReviewScope) {
  const { session, siteId, row, primary, production } = s;
  return JSON.stringify([session.token, session.user.id, session.tenant.id, siteId, row.id, row.version, row.status,
    row.baseReleaseId, row.baseGeneration, row.bundleKey, row.contentManifestSha256, row.approvedPolicyVersion,
    row.canonicalDomainBindingId, row.canonicalHost, primary, production.generation, production.currentReleaseId,
    production.primaryHostname, production.primaryProofReady, s.previewVerified, s.canSubmit, s.canReview,
    s.approvers, s.otherPublisher, reviewEligibility(s)]);
}

export function reviewSetup(update: (state: ReviewState) => void, fence = siteRequestFence, fetchImpl?: typeof fetch) {
  let ticket = fence.begin();
  let identity: string | undefined;
  let disposed = false;
  let state: ReviewState = { busy: false };
  let request: AbortController | undefined;
  function set(next: ReviewState) {
    state = next;
    update(next);
  }
  function stop() {
    request?.abort();
    request = undefined;
  }
  function sync(s: ReviewScope) {
    if (disposed) return;
    const next = reviewIdentity(s);
    if (!fence.isCurrent(ticket) || identity !== next) {
      stop();
      ticket = fence.begin();
      identity = next;
      set({ busy: false });
    }
  }
  function open(s: ReviewScope) {
    sync(s);
    if (disposed || state.step || state.refreshRequired) return;
    const { stale, review, submit } = reviewEligibility(s);
    const step = stale ? "stale" : review ? "approve" : submit ? "submit" : undefined;
    if (step) set({ busy: false, step });
  }
  function reject() {
    if (!disposed && !state.busy && state.step === "approve") set({ busy: false, step: "reject" });
  }
  function close() {
    if (disposed || !state.step) return;
    stop();
    set({ busy: false });
  }
  async function confirm(s: ReviewScope, reason = "") {
    sync(s);
    const { step } = state;
    if (disposed || !step || request || state.refreshRequired) return;
    const { row, primary } = s;
    const allowed = reviewEligibility(s);
    if (step === "stale" && allowed.stale === "replaced") {
      close();
      s.workspace();
      return;
    }
    const action = step === "stale" ? "submit" : step;
    if (!(action === "reject" ? allowed.review : allowed[action])) return;
    if (action === "reject" && !reason.trim()) {
      set({ step, busy: false, invalid: true, error: "请填写退回原因。" });
      return;
    }
    const controller = new AbortController();
    request = controller;
    const { signal } = controller;
    const watch = setInterval(() => sync(s), 200);
    signal.addEventListener("abort", () => clearInterval(watch), { once: true });
    set({ step, busy: true });
    let success: Detail["status"] | undefined;
    try {
      const client = createClient(s.session, s.siteId, { signal, fence, fetchImpl });
      const key = crypto.randomUUID();
      const expectedReleaseVersion = row.version;
      const bundle = { expectedReleaseVersion, bundleKey: row.bundleKey, contentManifestSha256: row.contentManifestSha256 };
      const result = action === "reject"
        ? await client.reject(row.id, key, { expectedReleaseVersion, reason: reason.trim() })
        : action === "submit" ? await client.submit(row.id, key, bundle)
        : await client.approve(row.id, key, {
          ...bundle, expectedBaseGeneration: row.baseGeneration, expectedBaseReleaseId: row.baseReleaseId,
          expectedDomainBindingId: primary!.id, expectedDomainGeneration: primary!.domainGeneration,
          expectedPolicyVersion: row.approvedPolicyVersion ?? HOSTED_ACTIVE_POLICY_VERSION,
        });
      const expected = { reject: "draft", submit: "awaiting_review", approve: "approved" };
      if (result.id !== row.id || result.version !== expectedReleaseVersion + 1 || result.status !== expected[action] ||
          (action === "approve" ? !result.approvalDigest : result.approvalDigest !== null || result.selfApproved)) {
        throw new Error();
      }
      success = result.status;
    } catch (error) {
      if (!signal.aborted) sync(s);
      if (!signal.aborted) set({ step, busy: false, error: formatHostedError(error) });
    } finally {
      clearInterval(watch);
      if (request === controller) {
        sync(s);
        request = undefined;
        if (!signal.aborted && success) {
          set({ busy: false, refreshRequired: true });
          s.refresh(success);
        }
      }
    }
  }
  return { open, reject, close, confirm, sync, cancel() { disposed = true; stop(); } };
}


export function showReviewDialog(dialog: HTMLDialogElement, opener: HTMLButtonElement | null) {
  dialog.showModal();
  return () => {
    dialog.close();
    if (opener?.isConnected) opener.focus();
  };
}

type ReviewActions = Pick<ReturnType<typeof reviewSetup>, "open" | "close" | "confirm" | "reject">;

export function ReleaseReviewView({ scope, state, actions }: {
  scope: ReviewScope; state: ReviewState; actions: ReviewActions;
}) {
  const heading = useId();
  const input = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const reason = useRef<HTMLTextAreaElement>(null);
  const { row, approvers, otherPublisher } = scope;
  const { step, busy } = state;
  const { stale, submit, approve, review } = reviewEligibility(scope);
  const visible = !!step;
  useEffect(() => {
    if (visible) return showReviewDialog(dialog.current!, opener.current);
  }, [visible]);
  useEffect(() => {
    if (step === "reject") reason.current?.focus();
  }, [step, state.invalid]);
  const blockers = row.preflight.blockingCodes.length;
  const blocked = blockers > 0 && (row.status === "draft" || !!stale);
  const separated = otherPublisher || approvers > 1;
  const draft = row.status === "draft" && row.kind === "standard" && scope.canSubmit;
  const label = stale ? "审核已失效" : review ? "审核" : "提交审核";
  const version = "v" + row.releaseNumber;
  const publisherNote = "此版本由你批准，且站点还有其他可发布成员或多位审核成员，需要由其他有发布权限的成员发布。";
  const title = step === "submit" ? "提交 " + version + " 审核" : step === "approve" ? "审核 " + version
    : step === "reject" ? "退回 " + version : "审核已失效";
  return <section className="hosted-inspection" aria-label="版本审核">
    {(draft || review || stale) && <button type="button" ref={opener} aria-haspopup="dialog"
      aria-disabled={state.refreshRequired} disabled={!review && !stale && !submit}
      onClick={() => actions.open(scope)}>{label}</button>}
    {blocked && <p>请先处理 {blockers} 个阻止发布的问题。</p>}
    {row.status === "approved" && row.approvedBy === scope.session.user.id && separated && <p>{publisherNote}</p>}
    {state.refreshRequired && <p role="status">版本信息可能已过期，请刷新状态。</p>}
    {step && <dialog className="release-review" ref={dialog} aria-modal="true" aria-labelledby={heading}
      aria-busy={busy} onCancel={event => { event.preventDefault(); actions.close(); }}
      onClose={event => { if (!event.currentTarget.open) actions.close(); }}>
      <h3 id={heading}>{title}</h3>
      {step === "submit" && <p>版本内容在创建时已固定，提交后也不能修改。如需修改，请在工作区编辑后创建新版本。</p>}
      {step === "approve" && <p>请在预览环境中查看此版本，并核对下方变更与阻止发布列表。</p>}
      {(step === "submit" || step === "approve") && <>
        {approvers > 1 && <p>此版本的创建人和提交人不能审核，请由其他有审核权限的成员批准。</p>}
        {approvers === 1 && scope.canReview && <p>你是此站点唯一有审核权限的成员，可以审核自己创建或提交的版本，本次批准会记入审计记录。</p>}
        <Summary row={row} stale={false} />
        <Preflight diff={row.preflight} labels={scope.labels ?? {}} />
      </>}
      {step === "reject" && <>
        <p>请写明需要修改的内容，提交人会看到这段说明。退回后版本回到草稿，内容保持不变；如需修改，请在工作区编辑后创建新版本。</p>
        <label htmlFor={input}>退回原因（必填）</label>
        <textarea ref={reason} id={input} required disabled={busy} aria-invalid={!!state.invalid}
          aria-describedby={state.error ? input + "-error" : undefined} />
      </>}
      {step === "stale" && stale && <p>{staleReviewCopy[stale]}</p>}
      {state.error && <p id={input + "-error"} role="alert">{state.error}</p>}
      <div className="capture-actions">
        {(step !== "stale" || stale === "replaced" || submit) &&
          <button type="button" disabled={busy || (step === "approve" && !approve) || (step === "submit" && !submit)}
            onClick={() => void actions.confirm(scope, reason.current?.value)}>
            {step === "submit" ? "提交审核" : step === "approve" ? "批准" : step === "reject" ? "确认退回"
              : stale === "replaced" ? "前往工作区创建新版本" : "重新提交审核"}
          </button>}
        {step === "approve" && <button type="button" disabled={busy} onClick={actions.reject}>退回</button>}
        <button type="button" onClick={actions.close}>取消</button>
      </div>
    </dialog>}
  </section>;
}

export function HostedReleaseReview(scope: ReviewScope) {
  const [state, setState] = useState<ReviewState>({ busy: false });
  const setup = useRef<ReturnType<typeof reviewSetup>>();
  useLayoutEffect(() => {
    const active = reviewSetup(setState);
    setup.current = active;
    return active.cancel;
  }, []);
  useLayoutEffect(() => { setup.current!.sync(scope); });
  return <ReleaseReviewView scope={scope} state={state} actions={{
    open: s => setup.current!.open(s), reject: () => setup.current!.reject(),
    close: () => setup.current!.close(), confirm: (s, reason) => setup.current!.confirm(s, reason),
  }} />;
}
