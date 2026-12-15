import { cliCatalog } from "../../../local-worker/cliCatalog";
import type {
  BridgeRole,
  CliId,
  Reading,
  ReadQuota,
  QuotaReply,
  Limits,
} from "../../../local-worker/cliContract";
import type { BridgeError } from "./cliBridgeClient";

export function quotaAllowed(
  ctx: {
    workspaceRole: BridgeRole;
    activeSiteId?: string;
    siteRole?: BridgeRole;
  },
  holder: boolean,
) {
  const privileged = (role?: BridgeRole) =>
    role === "owner" || role === "admin";
  return (
    holder === true ||
    privileged(ctx.workspaceRole) ||
    (!!ctx.activeSiteId && privileged(ctx.siteRole))
  );
}

export const quotaCopy = {
  heading: "CLI quota status",
  visibility:
    "Visible to the account holder and to workspace owners and administrators.",
  cli: "CLI",
  window: "Quota window",
  usage: "Window usage",
  remaining: "Remaining balance",
  resets: "Window resets",
  refreshed: "Last refreshed",
  refresh: "Refresh quota",
  loading: "Refreshing quota status...",
  defaultModel: "Use CLI default model",
  unavailable: "Status unavailable",
  unavailableText:
    "Quota status could not be read from the local CLI bridge. Submission is not blocked. Use Refresh quota to check again.",
  exhausted: "0% remaining",
  exhaustedText:
    "Reported remaining quota for this window is 0%. Submission is not blocked by BusinessHub Studio; use Refresh quota to check for updates.",
} as const;

export const bridgeCopy = {
  refreshAll: "Refresh all 9",
  progress:
    "Refreshing quota status across all 9 CLIs (<completedCount> of 9 complete)...",
  partial:
    "Quota refresh finished with partial results: <completedCount> of 9 CLIs updated and <failedCount> unavailable. Healthy CLI cards remain displayed; each CLI updates independently.",
  window:
    "Only the affected quota window is degraded; healthy sibling windows for <cliName> remain displayed. Submission is not blocked.",
  card: "Previous quota figures for <cliName> were cleared because this CLI could not be read. Other CLI cards remain unaffected, and submission is not blocked.",
  exhausted:
    "No usage or remaining counts are shown while this window is exhausted. Last refresh time remains visible along with window and reset metadata when reported, and submission is not blocked.",
  unsupported:
    "<cliName> does not provide native structured quota output. Status remains unavailable without blocking submission.",
  pairing: "Pair local CLI worker",
  instructions:
    "Start the BusinessHub Studio local launcher on this workstation and enter the one-time pairing code shown in the launcher terminal.",
  code: "One-time pairing code",
  pair: "Pair local worker",
  paired: "Local worker paired",
  bootstrap:
    "Pairing failed because the one-time pairing code is invalid, expired, already used, or locked after too many failed attempts. Restart the local launcher to generate a fresh code and try again.",
  expired:
    "Your local worker pairing has expired or was revoked. Cached quota readings were cleared; pair with the local launcher again to continue.",
  disconnect: "Disconnect local worker",
  confirmed:
    "Local worker disconnected. The pairing token was revoked, active local CLI processes were stopped, and cached quota readings were cleared.",
  unpaired:
    "CLI quota status is available only on a paired local workstation. Status is unavailable on unpaired devices or when the local worker is stopped, and submission is not blocked.",
  unsent:
    "Could not reach the local CLI worker before sending, so no request was sent to <cliName>. BusinessHub Studio will not fall back to a cloud server; start and pair the local worker, then submit again manually.",
  busy: "The local worker concurrency limit for <cliName> or active CLI requests has been reached. No request was started and no automatic retry will run; wait for active runs to finish, then try again manually.",
  native:
    "<cliName> does not support native structured output for copy generation. Execution was blocked before launch with no fallback scraping.",
  cancelInvoke:
    "Generation was cancelled and termination was requested for the local <cliName> process. Because the request was already dispatched, delivery, execution, and usage outcome may be uncertain. No automatic retry will run; submit again manually if needed.",
  cancelQuota:
    "Quota refresh for <cliName> was cancelled and termination was requested for the local process. Because the request was already dispatched, delivery, execution, and usage outcome may be uncertain; prior quota figures were cleared without blocking submission. No automatic retry will run; use Refresh quota manually if needed.",
  timeout:
    "Local generation with <cliName> timed out and the local process was stopped. Because the request was already dispatched, delivery, execution, and usage outcome may be uncertain. No automatic retry will run; submit again manually if needed.",
  uncertain:
    "The local CLI worker connection was lost or returned an unparseable reply after dispatch. Delivery, execution, process state, and usage outcome for <cliName> are uncertain. No automatic retry or cloud fallback will run; check local worker status before trying again manually.",
  invalid:
    "This local CLI request was rejected before execution because the request parameters are invalid. Check your inputs and try again manually.",
  unknownCli:
    "The selected CLI is not supported by the local worker bridge. Choose one of the covered CLIs and try again.",
  denied:
    "Access to the local CLI worker was denied before execution. No quota figures are displayed; verify you are using the local app in your active session and re-pair the local worker if needed.",
  generateDenied:
    "You do not have permission to generate copy with the local CLI worker in this workspace. Contact a workspace or store owner or administrator if you need generation access.",
  quotaDenied:
    "You do not have permission to view CLI quota status in this workspace. Only the local account holder and applicable workspace or store owners or administrators can view quota status.",
  tooLarge:
    "This local worker request was rejected before execution because the payload exceeded the local worker size limit. No automatic retry will run; shorten any editable input if applicable, or check the local worker size limit before trying again manually.",
} as const;
type Source = {
  state: () => { visible: boolean; limits: Limits; generation: number } | null;
  onReset: (fn: () => void) => () => void;
  readQuota: (
    request: ReadQuota,
    signal: AbortSignal,
  ) => Promise<QuotaReply | BridgeError>;
};
export type QuotaCard = { submissionBlocked: false } & (
  | {
      status: "unavailable";
      badge: string;
      copy: string;
      detail: string;
      error?: BridgeError;
    }
  | { status: "denied"; code: "ACCESS_DENIED"; copy: string }
  | { status: "idle" }
  | { status: "loading"; copy: string }
  | {
      status: "windows";
      refreshedAt: string;
      windows: Extract<
        Reading,
        { outputSource: "native_structured" }
      >["windows"];
      helper?: string;
    }
);
const unavailable = (detail: string, error?: BridgeError): QuotaCard => ({
  status: "unavailable",
  badge: quotaCopy.unavailable,
  copy: quotaCopy.unavailableText,
  detail,
  submissionBlocked: false,
  ...(error ? { error } : {}),
});
function display(cli: CliId, reply: QuotaReply | BridgeError): QuotaCard {
  const name = cliCatalog.find((e) => e.cli === cli)!.displayName;
  const render = (text: string) => text.replace("<cliName>", name);
  if (!reply.ok) {
    const code = reply.error.code;
    const message =
      code === "CLI_CANCELLED"
        ? bridgeCopy.cancelQuota
        : code === "CLI_CONCURRENCY_LIMITED"
          ? bridgeCopy.busy
          : code === "ACCESS_DENIED"
            ? bridgeCopy.denied
            : code === "INVALID_REQUEST"
              ? bridgeCopy.invalid
              : code === "BRIDGE_BODY_TOO_LARGE"
                ? bridgeCopy.tooLarge
                : code === "BRIDGE_UNAVAILABLE" &&
                    reply.error.delivery === "unknown"
                  ? bridgeCopy.uncertain
                  : bridgeCopy.card;
    return unavailable(render(message), reply);
  }
  const r = reply.reading;
  if (r.outputSource === "none")
    return unavailable(
      render(
        r.unreadableReason === "native_quota_unsupported"
          ? bridgeCopy.unsupported
          : bridgeCopy.card,
      ),
    );
  const mixed =
    r.windows.some((w) => w.status === "ok") &&
    r.windows.some((w) => w.status !== "ok");
  return {
    status: "windows",
    submissionBlocked: false,
    refreshedAt: r.refreshedAt,
    windows: r.windows,
    ...(mixed ? { helper: render(bridgeCopy.window) } : {}),
  };
}

export function createQuota(source: Source, changed: () => void = () => {}) {
  const cards = new Map<CliId, QuotaCard>();
  const latest = new Map<CliId, AbortController>();
  const running = new Set<CliId>();
  type Job = {
    cli: CliId;
    controller: AbortController;
    generation: number;
    resolve: () => void;
  };
  const queue: Job[] = [];
  function reset() {
    cards.clear();
    for (const c of latest.values()) c.abort();
    latest.clear();
    for (const job of queue.splice(0)) job.resolve();
    changed();
  }
  const unsubscribe = source.onReset(reset);
  function card(cli: CliId): QuotaCard {
    const state = source.state();
    if (!state) return unavailable(bridgeCopy.unpaired);
    if (!state.visible)
      return {
        status: "denied",
        code: "ACCESS_DENIED",
        copy: bridgeCopy.quotaDenied,
        submissionBlocked: false,
      };
    return cards.get(cli) ?? { status: "idle", submissionBlocked: false };
  }
  async function run({ cli, controller, generation, resolve }: Job) {
    const request: ReadQuota = {
      op: "readQuota",
      trigger: "manual",
      cli,
      requestId: crypto.randomUUID().replaceAll("-", ""),
    };
    const fresh = () =>
      source.state()?.generation === generation &&
      latest.get(cli) === controller;
    try {
      const reply = await source.readQuota(request, controller.signal);
      if (
        fresh() &&
        (!reply.ok ||
          (reply.requestId === request.requestId &&
            reply.cli === cli &&
            reply.op === request.op))
      )
        cards.set(cli, display(cli, reply));
    } catch {
      if (fresh())
        cards.set(
          cli,
          unavailable(
            bridgeCopy.uncertain.replace(
              "<cliName>",
              cliCatalog.find((e) => e.cli === cli)!.displayName,
            ),
          ),
        );
    } finally {
      running.delete(cli);
      if (fresh()) {
        latest.delete(cli);
        changed();
      }
      resolve();
      drain();
    }
  }
  // At most one active read per CLI, with independent completion under the global cap.
  function drain() {
    const state = source.state();
    if (!state?.visible) return;
    while (running.size < state.limits.maxConcurrentQuotaGlobal) {
      const index = queue.findIndex((job) => !running.has(job.cli));
      if (index < 0) return;
      const [job] = queue.splice(index, 1);
      if (
        job.controller.signal.aborted ||
        state.generation !== job.generation
      ) {
        job.resolve();
        continue;
      }
      running.add(job.cli);
      void run(job);
    }
  }
  function refresh(cli: CliId) {
    const state = source.state();
    if (!state?.visible) return Promise.resolve();
    latest.get(cli)?.abort();
    const controller = new AbortController();
    latest.set(cli, controller);
    cards.set(cli, {
      status: "loading",
      copy: quotaCopy.loading,
      submissionBlocked: false,
    });
    const done = new Promise<void>((resolve) =>
      queue.push({ cli, controller, generation: state.generation, resolve }),
    );
    changed();
    drain();
    return done;
  }
  return {
    card,
    refresh,
    refreshAll: () => Promise.all(cliCatalog.map((e) => refresh(e.cli))),
    dispose() {
      unsubscribe();
      reset();
    },
  };
}
