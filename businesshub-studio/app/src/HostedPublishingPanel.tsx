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
