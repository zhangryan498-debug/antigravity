import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CloudSession } from "./domain/cloudClient";
import { hostedSite as createClient } from "./domain/cloudClient";
import { siteRequestFence, siteScopeKey, type SiteRequestFence } from "./domain/cloudRequestGuard";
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

export function HostedPublishingPanel({ environments: [a, b], releases }: Props) {
  const ordered = a.environment === "preview" ? [a, b] : [b, a];
  return <section className="hosted-environments" aria-label="托管发布">
    {ordered.map(env => <EnvironmentCard key={env.environment} env={env} releases={releases} />)}
  </section>;
}

type Row = Awaited<ReturnType<Client["releases"]>>["releases"][number];
type Detail = Awaited<ReturnType<Client["detail"]>>;
type Diff = Awaited<ReturnType<Client["diff"]>>;
type Job = Awaited<ReturnType<Client["job"]>>;
type Drawer = {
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
type Inspection = {
  rows: Row[];
  staleIds: string[];
  cursor?: string | null;
  busy: boolean;
  error?: string;
  current: { id: string; releaseNumber: number }[];
  resolving: boolean;
  lookupError?: string;
  drawer?: Drawer;
};

const initial: Inspection = { rows: [], staleIds: [], busy: false, current: [], resolving: false };

export function inspectionSetup(
  session: CloudSession, siteId: string, environments: Props["environments"],
  update: (value: Inspection) => void, fence: SiteRequestFence = siteRequestFence, fetchImpl?: typeof fetch,
) {
  const ticket = fence.begin();
  const list = new AbortController();
  const client = createClient(session, siteId, { signal: list.signal, fence, fetchImpl });
  const current = () => !list.signal.aborted && fence.isCurrent(ticket);
  let view = initial;
  let selection: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function set(patch: Partial<Inspection>) {
    if (!current()) return;
    view = { ...view, ...patch };
    update(view);
  }

  async function resolveVersions() {
    const ids = new Set(environments.map(env => env.currentReleaseId));
    const missing = [...ids].filter((id): id is string => id !== null && !view.rows.some(row => row.id === id) && !view.current.some(row => row.id === id));
    if (!missing.length) return set({ lookupError: undefined });
    set({ resolving: true, lookupError: undefined });
    await Promise.all(missing.map(async id => {
      try {
        const row = await client.detail(id);
        if (row.id !== id) throw new Error();
        set({ current: [...view.current, { id, releaseNumber: row.releaseNumber }] });
      } catch (error) {
        set({ lookupError: formatHostedError(error) });
      }
    }));
    set({ resolving: false });
  }

  async function more() {
    if (!current() || view.busy || view.cursor === null) return;
    const needVersions = view.cursor === undefined || !!view.lookupError;
    set({ busy: true, error: undefined });
    try {
      const page = await client.releases({ cursor: view.cursor });
      set({ rows: [...view.rows, ...page.releases], cursor: page.nextCursor });
    } catch (error) {
      set({ error: formatHostedError(error) });
    }
    if (current() && needVersions) await resolveVersions();
    set({ busy: false });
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

  function applyDetail(signal: AbortSignal, detail: Detail, jobBusy: boolean) {
    if (!current() || signal.aborted || view.drawer?.id !== detail.id) return;
    const { approvalDigest, ...row } = detail;
    void approvalDigest;
    set({
      staleIds: view.staleIds.filter(id => id !== detail.id),
      rows: view.rows.map(previous => previous.id === detail.id ? row : previous),
      drawer: { ...view.drawer, detail, jobBusy, refresh: undefined },
    });
  }

  async function refresh(signal: AbortSignal, id: string) {
    if (!current() || signal.aborted || view.drawer?.id !== id) return;
    patchDrawer(signal, { refresh: view.drawer.refresh === "stale" ? "retrying" : "loading" });
    try {
      const detail = await selectedClient(signal).detail(id);
      if (detail.id !== id) throw new Error();
      applyDetail(signal, detail, false);
    } catch {
      if (signal.aborted || view.drawer?.id !== id) return;
      set({ staleIds: [...view.staleIds.filter(previous => previous !== id), id],
        drawer: { ...view.drawer, refresh: "stale" } });
    }
  }

  function retry() {
    if (selection && view.drawer?.refresh === "stale") return refresh(selection.signal, view.drawer.id);
  }

  async function poll(signal: AbortSignal, id: string, jobId: string) {
    if (!current() || signal.aborted) return;
    try {
      const job = await selectedClient(signal).job(jobId);
      if (!current() || signal.aborted) return;
      if (job.jobId !== jobId || job.targetId !== id) throw new Error();
      const jobBusy = job.status === "queued" || job.status === "running";
      patchDrawer(signal, { job, jobBusy });
      if (!jobBusy && view.drawer?.detail?.status === "publishing") return refresh(signal, id);
      if (jobBusy && current() && !signal.aborted) timer = setTimeout(() => void poll(signal, id, jobId), 2000);
    } catch (error) {
      patchDrawer(signal, { job: undefined, jobBusy: false, jobError: formatHostedError(error) });
    }
  }

  async function open(id: string) {
    if (!current()) return;
    stop();
    selection = new AbortController();
    const { signal } = selection;
    set({ drawer: { id, diffBusy: false, jobBusy: false } });
    const diff = changes();
    try {
      const detail = await selectedClient(signal).detail(id);
      if (detail.id !== id) throw new Error();
      applyDetail(signal, detail, !!detail.jobId);
      if (detail.jobId) await poll(signal, id, detail.jobId);
    } catch (error) {
      patchDrawer(signal, { detailError: formatHostedError(error) });
    }
    await diff;
  }

  return { more, open, changes, close, retry, cancel() { list.abort(); stop(); } };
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

function Preflight({ diff, labels }: { diff: Diff; labels: Labels }) {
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
      <HostedPublishingPanel environments={environments} releases={[...view.rows, ...view.current]} />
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

type Scope = { session: CloudSession; siteId: string; environments: Props["environments"]; labels?: Labels; workspace?: Workspace };

function ScopedInspection({ session, siteId, environments, labels, workspace }: Scope) {
  const [view, setView] = useState(initial);
  const setup = useRef<ReturnType<typeof inspectionSetup>>();
  useLayoutEffect(() => {
    const active = inspectionSetup(session, siteId, environments, setView);
    setup.current = active;
    void active.more();
    return active.cancel;
  }, [session, siteId, environments]);
  return <>
    {workspace && <ReleaseCapture session={session} siteId={siteId} environments={environments} workspace={workspace} />}
    <InspectionView environments={environments} labels={labels} view={view} actions={{
      retry: () => setup.current!.retry(), more: () => setup.current!.more(), changes: () => setup.current!.changes(),
      open: id => setup.current!.open(id), close: () => setup.current!.close(),
    }} />
  </>;
}

// The parent owns the authoritative environment snapshot. A job result never implies activation.
export function HostedReleaseInspection(props: Omit<Scope, "session"> & { session: CloudSession | null }) {
  const { session, siteId } = props;
  if (!session || !siteId) return null;
  const scope = siteScopeKey({ accountId: session.user.id, tenantId: session.tenant.id, siteId });
  const ticket = siteRequestFence.begin();
  return <ScopedInspection {...props} session={session} key={[scope, ticket.generation, ticket.siteGeneration].join(":")} />;
}

type Revisions = Pick<Parameters<Client["capture"]>[1], "expectedWorkspaceRevision" | "expectedSiteRevision">;
type Workspace = {
  dirty: boolean;
  saved: Revisions;
  save: (signal: AbortSignal) => Promise<Revisions | false>;
  discard?: (signal: AbortSignal) => void | boolean | Promise<void | boolean>;
};
type CaptureState = {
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
  fence: SiteRequestFence = siteRequestFence, fetchImpl?: typeof fetch,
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
  function close() {
    request?.abort();
    if (current()) set(idleCapture);
  }

  async function run(
    choice: "start" | "save" | "discard", workspace: Workspace,
    environments: Props["environments"], session: CloudSession,
  ) {
    const { ready, production } = targets(environments);
    if (!current() || state.busy || !ready || state.modal !== (choice !== "start")) return;
    if (choice === "start" && workspace.dirty) {
      set({ modal: true, busy: false });
      return;
    }
    request = new AbortController();
    const { signal } = request;
    const active = () => current() && !signal.aborted;
    set({ modal: state.modal, busy: true });
    let revisions = workspace.saved;
    try {
      if (choice === "save") {
        const saved = await workspace.save(signal);
        if (!saved) throw new Error();
        revisions = saved;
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
    try {
      const client = createClient(session, siteId, { signal, fence, fetchImpl });
      const { releaseNumber, previewOnlyHost } = await client.capture(crypto.randomUUID(), {
        expectedWorkspaceRevision: revisions.expectedWorkspaceRevision,
        expectedSiteRevision: revisions.expectedSiteRevision,
        expectedBaseGeneration: production.generation,
        expectedBaseReleaseId: production.currentReleaseId,
        assetUploadIds: [],
      });
      if (active()) set({ ...idleCapture, result: { releaseNumber, previewOnlyHost } });
    } catch (error) {
      if (active()) set({ ...idleCapture, error: formatHostedError(error) });
    }
  }
  return { run, close, cancel() { disposed = true; request?.abort(); } };
}

type CaptureActions = { run: (choice: "start" | "save" | "discard") => void; close: () => void };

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
  return <dialog ref={ref} className="release-unsaved" aria-modal="true" aria-labelledby={heading}
    aria-busy={state.busy} onCancel={event => {
      event.preventDefault();
      actions.close();
    }} onClose={event => { if (!event.currentTarget.open) actions.close(); }}>
    <h3 id={heading}>工作区有未保存的更改</h3>
    <p>保存后创建版本，或放弃更改并使用上次保存的内容创建版本。</p>
    {state.error && <p role="alert">{state.error}</p>}
    {!ready && <p role="alert">{formatHostedError("PREVIEW_DOMAIN_NOT_READY")}</p>}
    <div className="capture-actions">
      <button type="button" disabled={state.busy || !ready} onClick={() => actions.run("save")}>保存并创建</button>
      <button type="button" disabled={state.busy || !ready} onClick={() => actions.run("discard")}>放弃更改并创建</button>
      <button type="button" onClick={actions.close}>取消</button>
    </div>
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
    {state.modal ? <ReleaseUnsavedModal state={state} opener={opener} actions={actions} ready={ready} />
      : state.error && <p role="alert">{state.error}</p>}
    {state.result && <div aria-live="polite">已创建版本 v{state.result.releaseNumber} <ReleaseTarget previewOnly={state.result.previewOnlyHost} /></div>}
  </section>;
}

function ReleaseCapture({ session, siteId, environments, workspace }: Scope & { workspace: Workspace }) {
  const [state, setState] = useState(idleCapture);
  const setup = useRef<ReturnType<typeof captureSetup>>();
  useLayoutEffect(() => {
    const active = captureSetup(siteId, setState);
    setup.current = active;
    return active.cancel;
  }, [siteId]);
  return <CaptureView environments={environments} state={state} actions={{
    run: choice => void setup.current!.run(choice, workspace, environments, session),
    close: () => setup.current!.close(),
  }} />;
}
