/**
 * U-13: every cloud request is tied to the session it was started for.
 *
 * A request takes a ticket when it starts. Logout, a token change or a tenant
 * change bumps the generation, so the ticket of every request started earlier
 * stops being current. Callers check the ticket on BOTH the success and the
 * failure path before touching any state: a late response (or a late 401) from
 * an old session is dropped instead of restoring or logging out the new one.
 *
 * A revision change alone (same token and tenant) does not invalidate requests.
 */

export type GuardedSession = { token: string; tenant: { id: string } } | null;

export type CloudRequestTicket = { readonly generation: number };

export function cloudSessionKey(session: GuardedSession): string {
  return session ? `${session.token}\u0000${session.tenant.id}` : "";
}

/** Thrown by a guard check; callers swallow it without touching state. */
export class StaleCloudResponseError extends Error {
  readonly code = "STALE_CLOUD_RESPONSE";
  constructor() {
    super("会话已变更，已忽略旧请求的响应");
    this.name = "StaleCloudResponseError";
  }
}

export class CloudRequestGuard {
  private key: string;
  private generation = 0;

  constructor(initial: GuardedSession = null) {
    this.key = cloudSessionKey(initial);
  }

  /**
   * Record the session now in effect. Call this synchronously, before the new
   * session is rendered, so no late response can slip in between.
   */
  noteSession(session: GuardedSession): void {
    const next = cloudSessionKey(session);
    if (next !== this.key) {
      this.key = next;
      this.generation += 1;
    }
  }

  /** Invalidate every request in flight (e.g. logout has started). */
  invalidate(): void {
    this.generation += 1;
  }

  begin(): CloudRequestTicket {
    return { generation: this.generation };
  }

  isCurrent(ticket: CloudRequestTicket): boolean {
    return ticket.generation === this.generation;
  }
}

/** The app-wide guard: App notes every session change, CloudWorkbench checks it. */
export const cloudRequestGuard = new CloudRequestGuard();

/** M2-S6a: the (account, tenant, site) a site fetch or save was started for. */
export type SiteRequestScope = {
  accountId: string;
  tenantId: string;
  siteId: string;
} | null;

export type SiteRequestTicket = {
  readonly generation: number;
  readonly siteGeneration: number;
};

export function siteScopeKey(scope: SiteRequestScope): string {
  return scope
    ? [scope.accountId, scope.tenantId, scope.siteId]
        .map(encodeURIComponent)
        .join("\u0000")
    : "";
}

/**
 * M2-S6a: fences site fetches and saves. A ticket stays current only while
 * both the session generation (logout, token or tenant change) and the site
 * scope (account, tenant or site switch, sign-out) are unchanged; a late
 * response or late failure is discarded instead of touching the active draft.
 */
export class SiteRequestFence {
  private readonly session: CloudRequestGuard;
  private key: string;
  private siteGeneration = 0;

  constructor(session: CloudRequestGuard, initial: SiteRequestScope = null) {
    this.session = session;
    this.key = siteScopeKey(initial);
  }

  /** Call synchronously on every account, tenant or site switch and on sign-out (null). */
  noteScope(scope: SiteRequestScope): void {
    const next = siteScopeKey(scope);
    if (next !== this.key) {
      this.key = next;
      this.siteGeneration += 1;
    }
  }

  invalidate(): void {
    this.siteGeneration += 1;
  }

  begin(): SiteRequestTicket {
    return {
      generation: this.session.begin().generation,
      siteGeneration: this.siteGeneration,
    };
  }

  isCurrent(ticket: SiteRequestTicket): boolean {
    return (
      this.session.isCurrent({ generation: ticket.generation }) &&
      ticket.siteGeneration === this.siteGeneration
    );
  }

  /** Runs a request and applies its value only if the ticket is still current. */
  async run<T>(
    request: () => Promise<T>,
    apply: (value: T) => void,
  ): Promise<"applied" | "discarded"> {
    const ticket = this.begin();
    let value: T;
    try {
      value = await request();
    } catch (error) {
      if (!this.isCurrent(ticket)) return "discarded";
      throw error;
    }
    if (!this.isCurrent(ticket)) return "discarded";
    apply(value);
    return "applied";
  }
}

/** The app-wide site fence, chained to the session guard. */
export const siteRequestFence = new SiteRequestFence(cloudRequestGuard);

/** M2-S6b: a fenced request's outcome; late success and late failure both read as discarded. */
export type FencedResult<T> = { status: "applied"; value: T } | { status: "discarded" };

/**
 * M2-S6b: runs a site sync request (detail, save, manifest, ...) under `fence`.
 * Its value comes back only while the ticket is current; a late response or a
 * late rejection after an account, tenant or site switch, or sign-out (null),
 * is dropped instead of being returned or thrown.
 */
export async function runFencedResult<T>(
  request: () => Promise<T>,
  fence: SiteRequestFence = siteRequestFence,
): Promise<FencedResult<T>> {
  const ticket = fence.begin();
  let value: T;
  try {
    value = await request();
  } catch (error) {
    if (!fence.isCurrent(ticket)) return { status: "discarded" };
    throw error;
  }
  if (!fence.isCurrent(ticket)) return { status: "discarded" };
  return { status: "applied", value };
}
