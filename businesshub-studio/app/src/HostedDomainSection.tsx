import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { hostedSite, type CloudSession } from "./domain/cloudClient";
import { siteRequestFence, siteScopeKey, type SiteRequestFence } from "./domain/cloudRequestGuard";
import { formatHostedError } from "./p14ErrorCopy";

type Client = ReturnType<typeof hostedSite>;
type Environment = Awaited<ReturnType<Client["environments"]>>["environments"][number];
type Domain = Awaited<ReturnType<Client["register"]>>;
type Slot = { env: Environment; domain?: Domain };
type Action =
  | { kind: "refresh" }
  | { kind: "register"; hostname: string; slot: Slot }
  | { kind: "verify" | "promote"; slot: Slot };
type View = { slots: Slot[]; busy: boolean; error?: string };
const labels = {
  pending_ownership: "待验证所有权",
  verified_ownership: "所有权已验证",
  tls_pending: "证书准备中",
  ready: "已就绪",
  failed: "验证失败",
  suspended: "已暂停",
  retired: "已停用",
};

function vacant(env: Environment) {
  return env.primaryHostname === null && env.activeDomainBindingId === null && env.currentReleaseId === null;
}

function ready(domain: Domain) {
  return (
    domain.status === "ready" &&
    domain.proofReady &&
    domain.expiresAt !== null &&
    Date.parse(domain.expiresAt) > Date.now()
  );
}

// One lifetime per mounted account, tenant and site. The shared fence also
// invalidates callbacks between sign-out starting and React committing it.
export function domainSetup(
  session: CloudSession,
  siteId: string,
  update: (view: View) => void,
  fence: SiteRequestFence = siteRequestFence,
  fetchImpl?: typeof fetch,
) {
  const controller = new AbortController();
  const { signal } = controller;
  const ticket = fence.begin();
  const current = () => !signal.aborted && fence.isCurrent(ticket);
  const client = hostedSite(session, siteId, { signal, fence, fetchImpl });
  let slots: Slot[] = [];
  let busy = false;

  async function verify(domain: Domain, key: string) {
    const accepted = await client.verify(domain.id, key, {
      environment: domain.environment,
      expectedDomainGeneration: domain.domainGeneration,
    });
    if (accepted.targetId !== domain.id) throw "INVALID_STATE";
    // Once accepted, even an unsuccessful job can advance the domain generation.
    return pollVerification(domain, accepted.jobId).catch(formatHostedError);
  }

  async function pollVerification(domain: Domain, jobId: string): Promise<undefined> {
    for (let attempt = 0; attempt < 30 && current(); attempt++) {
      if (attempt) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(finish, 2000);
          function finish() {
            clearTimeout(timer);
            signal.removeEventListener("abort", finish);
            resolve();
          }
          signal.addEventListener("abort", finish, { once: true });
        });
      }
      if (!current()) return;
      const job = await client.job(jobId);
      if (!current()) return;
      if (job.jobId !== jobId || job.targetId !== domain.id) throw "INVALID_STATE";
      if (job.status === "succeeded") return;
      if (job.status === "failed" || job.status === "dead_letter") throw job.safeErrorCode;
    }
    throw "TIMEOUT";
  }

  async function mutate(action: Exclude<Action, { kind: "refresh" }>) {
    const { env, domain } = action.slot;
    if (!slots.includes(action.slot) || !vacant(env) || domain?.isPrimary) throw "VERSION_CONFLICT";
    const base = {
      environment: env.environment,
      expectedEnvironmentGeneration: env.generation,
      expectedIncumbentPrimaryId: null,
      expectedIncumbentPrimaryGeneration: 0,
    };
    const key = crypto.randomUUID();
    if (action.kind === "register" && !domain) {
      if (!/^[a-z0-9.-]+$/i.test(action.hostname.trim())) throw "VALIDATION_FAILED";
      await client.register(key, { ...base, hostname: action.hostname });
    } else if (action.kind === "verify" && domain) {
      return verify(domain, key);
    } else if (action.kind === "promote" && domain && ready(domain)) {
      await client.promote(domain.id, key, { ...base, expectedDomainGeneration: domain.domainGeneration });
    } else throw "DOMAIN_NOT_READY";
  }

  async function run(action: Action) {
    if (!current() || busy) return;
    busy = true;
    update({ slots, busy });
    let error: string | undefined;
    try {
      if (action.kind !== "refresh") {
        error = await mutate(action);
        // A failed refresh must not offer the pre-mutation actions again.
        if (current()) slots = [];
      }
      if (!current()) return;
      const [{ environments }, { domains }] = await Promise.all([client.environments(), client.domains()]);
      if (!current()) return;
      slots = environments.map((env) => {
        const active = domains.filter((d) => d.environment === env.environment && d.status !== "retired");
        return { env, domain: active.find((d) => d.isPrimary) ?? active[0] };
      });
    } catch (err) {
      error ??= formatHostedError(err);
    } finally {
      busy = false;
      if (current()) update({ slots, busy, error });
    }
  }
  return { run, cancel: () => controller.abort() };
}

function timestamp(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "暂无记录";
  return <time dateTime={value}>{new Date(value).toLocaleString("zh-CN")}</time>;
}

export function DomainCards({ view, run }: { view: View; run: (action: Action) => void }) {
  return (
    <section className="hosted-domains" aria-label="自定义域名" aria-busy={view.busy}>
      <h3>自定义域名</h3>
      <p>请输入你自己拥有的域名。预览环境和正式环境需要使用两个不同的域名。</p>
      <button type="button" disabled={view.busy} onClick={() => run({ kind: "refresh" })}>
        刷新域名列表
      </button>
      <p role="status">{view.busy ? "正在更新域名状态，请稍候。" : ""}</p>
      {view.error && <p role="alert">{view.error}</p>}
      <div className="hosted-domain-grid">
        {view.slots.map((slot) => {
          const { env, domain } = slot;
          const name = env.environment === "preview" ? "预览环境" : "正式环境";
          const initial = vacant(env) && !domain?.isPrimary;
          const ok = domain && ready(domain);
          const warning = domain && ["failed", "suspended", "ready"].includes(domain.status) && !ok;
          return (
            <fieldset key={env.environment} disabled={view.busy}>
              <legend>
                {!domain && initial ? "添加" : ""}
                {name}域名
              </legend>
              {!domain ? (
                initial ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      run({
                        kind: "register",
                        slot,
                        hostname: String(new FormData(event.currentTarget).get("hostname")),
                      });
                    }}
                  >
                    <label>
                      域名
                      <input
                        name="hostname"
                        pattern="[a-zA-Z0-9.\-]+"
                        title="域名只能含字母、数字、点和连字符"
                        required
                        autoCapitalize="none"
                        spellCheck={false}
                      />
                    </label>
                    <button type="submit">添加域名</button>
                  </form>
                ) : (
                  <p>域名信息不完整。环境状态可能已变更。请刷新域名列表。</p>
                )
              ) : (
                <>
                  <strong>
                    {domain.hostname}
                    {domain.isPrimary && "（主域名）"}
                  </strong>
                  <span
                    className="hosted-domain-badge"
                    data-tone={ok ? "ready" : warning ? "warning" : "pending"}
                  >
                    <Icon name={ok ? "check" : warning ? "alert" : "clock"} />
                    {domain.status === "ready" && !ok ? "需重新验证" : labels[domain.status]}
                  </span>
                  {domain.lastErrorCode && <p>{formatHostedError(domain.lastErrorCode)}</p>}
                  {initial && domain.challengeInstructions && (
                    <>
                      <p>在你的域名服务商处添加以下 TXT 记录，然后选择"检查记录"。</p>
                      <code>
                        {domain.challengeInstructions.type} · {domain.challengeInstructions.name}
                      </code>
                    </>
                  )}
                  <dl>
                    <dt>所有权验证时间</dt>
                    <dd>{timestamp(domain.ownershipVerifiedAt)}</dd>
                    <dt>证书验证时间</dt>
                    <dd>{timestamp(domain.tlsVerifiedAt)}</dd>
                    <dt>所有权证明到期时间</dt>
                    <dd>{timestamp(domain.expiresAt)}</dd>
                    <dt>验证记录到期时间</dt>
                    <dd>{timestamp(domain.challengeExpiresAt)}</dd>
                  </dl>
                  {initial &&
                    (ok ? (
                      <>
                        <p>
                          {domain.hostname} 已就绪，但还不是{name}的主域名。请选择"设为主域名"。
                        </p>
                        <button type="button" onClick={() => run({ kind: "promote", slot })}>
                          设为主域名
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={() => run({ kind: "verify", slot })}>
                        检查记录
                      </button>
                    ))}
                </>
              )}
            </fieldset>
          );
        })}
      </div>
    </section>
  );
}

type Props = { session: CloudSession; siteId: string };
function ScopedDomains({ session, siteId }: Props) {
  const [view, setView] = useState<View>({ slots: [], busy: true });
  const setup = useRef<ReturnType<typeof domainSetup>>();
  useLayoutEffect(() => {
    const active = domainSetup(session, siteId, setView);
    setup.current = active;
    void active.run({ kind: "refresh" });
    return active.cancel;
  }, [session, siteId]);
  return <DomainCards view={view} run={(action) => void setup.current?.run(action)} />;
}

export function HostedDomainSection({ session, siteId }: { session: CloudSession | null; siteId: string }) {
  if (!session || !siteId) return null;
  const scope = siteScopeKey({ accountId: session.user.id, tenantId: session.tenant.id, siteId });
  const ticket = siteRequestFence.begin();
  return (
    <ScopedDomains
      key={[scope, ticket.generation, ticket.siteGeneration].join(":")}
      session={session}
      siteId={siteId}
    />
  );
}
