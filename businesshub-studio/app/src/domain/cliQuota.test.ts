import { expect, it, vi } from "vitest";
import { createQuota, quotaAllowed, quotaCopy, bridgeCopy } from "./cliQuota";
import {
  createBridge,
  type LiveSession,
  type Exchange,
} from "./cliBridgeClient";
import { cliCatalog } from "../../../local-worker/cliCatalog";
import {
  parseLimits,
  type Reading,
  type ReadQuota,
} from "../../../local-worker/cliContract";

const time = Date.UTC(2026, 11, 14);
const refreshedAt = new Date(time).toISOString();
const resetsAt = new Date(time + 120000).toISOString();
const healthy = {
  status: "ok",
  window: "day",
  usage: { value: 0, unit: "%" },
  remaining: { value: 100, unit: "%" },
} as const;
const normal: Reading = {
  refreshedAt,
  submissionBlocked: false,
  outputSource: "native_structured",
  windows: [healthy],
};
const unsupported: Reading = {
  refreshedAt,
  submissionBlocked: false,
  outputSource: "none",
  status: "unreadable",
  unreadableReason: "native_quota_unsupported",
};
function setup(holder = false) {
  const live: LiveSession = {
    sessionEpoch: "one",
    activeMode: "cli",
    activeSiteId: "site",
    owns: () => true,
    session: {
      user: { id: "u" },
      tenant: { id: "t" },
      role: "owner",
      permissions: [],
    },
  };
  let read = async (r: ReadQuota): Promise<Reading> =>
    r.cli === "hermes" ? unsupported : normal;
  const requests: ReadQuota[] = [];
  const exchange: Exchange = async (c) => {
    if (c.path === "/health")
      return {
        status: 200,
        body: {
          ok: true,
          protocolVersion: "q13c-r5",
          hostFamily: "ipv4",
          transport: "loopback_http",
          limits: parseLimits(),
          paired: true,
        },
      };
    if (c.path === "/pair")
      return {
        status: 200,
        body: {
          ok: true,
          token: "A".repeat(43),
          pairingId: "B".repeat(42) + "A",
          localAccountId: "A".repeat(22),
          holder,
          bindingEpoch: "one",
          expiresAt: new Date(time + 300000).toISOString(),
        },
      };
    if (c.path === "/read-quota") {
      const { cli, op, requestId, trigger } = JSON.parse(c.body!);
      const r = { cli, op, requestId, trigger };
      requests.push(r);
      return {
        status: 200,
        body: { cli, op, requestId, ok: true, reading: await read(r) },
      };
    }
    return { status: 200, body: { ok: true } };
  };
  const bridge = createBridge(() => live, {
    exchange,
    now: () => time,
    catalog: cliCatalog.map((e) => ({
      ...e,
      nativeQuotaSupported: e.cli !== "hermes",
    })),
  });
  const dashboard = createQuota(bridge);
  return {
    live,
    bridge,
    dashboard,
    requests,
    pair: () => bridge.pair({ value: "x" }),
    respond: (fn: typeof read) => {
      read = fn;
    },
  };
}
it.each(["owner", "admin"] as const)(
  "accepts workspace or matching site %s independently of generation",
  (role) => {
    expect(quotaAllowed({ workspaceRole: role }, false)).toBe(true);
    expect(
      quotaAllowed(
        { workspaceRole: "viewer", activeSiteId: "s", siteRole: role },
        false,
      ),
    ).toBe(true);
    expect(
      quotaAllowed({ workspaceRole: "viewer", siteRole: role }, false),
    ).toBe(false);
  },
);
it.each([true, false])(
  "uses only worker holder assertion %s and matching grants",
  async (holder) => {
    const f = setup(holder);
    f.live.session.role = "viewer";
    f.live.session.siteRoles = [
      { siteId: "else", role: "admin", permissions: [] },
    ];
    f.live.session.permissions = ["ai:generate"];
    await f.pair();
    await f.dashboard.refresh("codex");
    expect(f.requests.length).toBe(holder ? 1 : 0);
    expect(f.dashboard.card("codex").status).toBe(
      holder ? "windows" : "denied",
    );
  },
);
it("2a nonblocking, no automatic reads, R1 followed by R3 with independent Q1", async () => {
  const f = setup();
  const q = f.dashboard;
  await q.refreshAll();
  expect(q.card("codex")).toMatchObject({
    badge: "Status unavailable",
    submissionBlocked: false,
  });
  await f.pair();
  expect(f.requests).toHaveLength(0);
  await q.refresh("codex");
  expect(f.requests).toHaveLength(1);
  await q.refreshAll();
  expect(new Set(f.requests.map((r) => r.requestId)).size).toBe(10);
  expect(f.requests.every((r) => r.trigger === "manual")).toBe(true);
  expect(new Set(f.requests.slice(1).map((r) => r.cli))).toEqual(
    new Set(cliCatalog.map((e) => e.cli)),
  );
  expect(q.card("hermes")).toMatchObject({
    badge: "Status unavailable",
    detail: bridgeCopy.unsupported.replace("<cliName>", "Hermes"),
  });
  expect(q.card("codex").status).toBe("windows");
});
it("D1 and E2 replace stale counts only for degraded windows and clear a failed card", async () => {
  const f = setup();
  await f.pair();
  const q = f.dashboard;
  await q.refreshAll();
  const exhausted = { status: "exhausted", window: "week", resetsAt } as const;
  const missing = {
    status: "unreadable",
    window: "month",
    unreadableReason: "missing_data",
  } as const;
  f.respond(async () => ({
    ...normal,
    windows: [healthy, exhausted, missing],
  }));
  await q.refresh("codex");
  const card = q.card("codex");
  expect(card).toMatchObject({
    status: "windows",
    refreshedAt,
    submissionBlocked: false,
  });
  if (card.status === "windows")
    expect(card.windows).toEqual([healthy, exhausted, missing]);
  f.respond(async () => {
    throw Error();
  });
  await q.refresh("codex");
  expect(q.card("codex")).not.toHaveProperty("windows");
  expect(q.card("qoder")).toHaveProperty("windows");
});
it("drops older attempts and clears all cached and outstanding reads on switch", async () => {
  const f = setup();
  await f.pair();
  let release!: (r: Reading) => void;
  f.respond(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const first = f.dashboard.refresh("codex");
  await vi.waitFor(() => expect(f.requests).toHaveLength(1));
  f.respond(async () => normal);
  await f.dashboard.refresh("codex");
  release(unsupported);
  await first;
  expect(f.dashboard.card("codex").status).toBe("windows");
  f.respond(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const task = f.dashboard.refreshAll();
  await vi.waitFor(() => expect(f.requests).toHaveLength(5));
  f.live.sessionEpoch = "other";
  f.bridge.sync();
  expect(f.dashboard.card("codex").status).toBe("unavailable");
  release(normal);
  await task;
  expect(f.requests).toHaveLength(5);
  expect(f.dashboard.card("codex")).not.toHaveProperty("windows");
});
it("rejects stale readings", async () => {
  const f = setup();
  await f.pair();
  f.respond(async () => ({
    ...normal,
    refreshedAt: new Date(time - 1).toISOString(),
  }));
  await f.dashboard.refresh("codex");
  expect(f.dashboard.card("codex").status).toBe("unavailable");
});
it("uses exact §11 and Addendum 2 rows 31–60", async () => {
  const name = "node:fs";
  const doc: string = (await import(name)).readFileSync(
    new URL("../../../docs/copy/sweep11-custom-endpoint.md", import.meta.url),
    "utf8",
  );
  for (const text of Object.values(quotaCopy))
    expect(doc).toContain("`" + text + "`");
  Object.values(bridgeCopy).forEach((text, i) =>
    expect(
      doc.split("\n").find((line) => line.startsWith("| " + (31 + i) + " |")),
    ).toContain("`" + text + "`"),
  );
});
