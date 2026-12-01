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
