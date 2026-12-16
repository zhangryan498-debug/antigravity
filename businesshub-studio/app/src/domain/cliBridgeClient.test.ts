import { createElement } from "react";
import { Icon } from "../Icon";
import { renderToStaticMarkup } from "react-dom/server";
import { QuotaReading } from "../CliQuotaDashboard";
import { bridgeCopy, createQuota } from "./cliQuota";
import { describe, expect, it, vi, afterEach } from "vitest";
import {
  createBridge,
  type Exchange,
  type LiveSession,
} from "./cliBridgeClient";
import {
  parseLimits,
  type Invoke,
  type Request,
  type PairSessionContext,
  type ReadQuota,
  BRIDGE_TOKEN_HEADER,
  SESSION_CONTEXT_HEADER,
  encodeSessionContext,
} from "../../../local-worker/cliContract";
import { cliCatalog } from "../../../local-worker/cliCatalog";

const now = Date.UTC(2026, 11, 14);
const limits = parseLimits({ maxRequestBodyBytes: 4096 });
const health = {
  ok: true,
  transport: "loopback_http",
  paired: true,
  hostFamily: "ipv4",
  limits,
  protocolVersion: "q13c-r5",
};
const success = {
  ok: true,
  pairingId: "B".repeat(42) + "A",
  token: "A".repeat(43),
  bindingEpoch: "e",
  expiresAt: new Date(now + 300000).toISOString(),
  localAccountId: "A".repeat(22),
  holder: false,
};
const ok = (body: unknown) => ({ status: 200, body });
const invoke: Invoke = {
  op: "invoke",
  requestId: "one",
  cli: "codex",
  prompt: {
    target: { kind: "product", field: "seoTitle", productId: "p" },
    maxChars: 70,
  },
};
const site: Invoke = {
  ...invoke,
  prompt: { target: { kind: "site", field: "headline" }, maxChars: 160 },
};
const quota: ReadQuota = {
  op: "readQuota",
  cli: "codex",
  requestId: "q",
  trigger: "manual",
};
const supported = cliCatalog.map((e) => ({
  ...e,
  nativeInvokeSupported: true,
  nativeQuotaSupported: e.cli === "hermes",
  models: ["Test"],
  defaultEfforts: ["low"],
  perModelEfforts: { Test: ["high"] },
}));
function fixture(handler?: Exchange, locked = false) {
  const live: LiveSession = {
    sessionEpoch: "e",
    activeMode: "cli",
    activeSiteId: "site-default",
    session: {
      user: { id: "用户" },
      tenant: { id: "t" },
      role: "owner",
      permissions: ["other", "ai:generate"],
      siteRoles: [{ siteId: "site-default", role: "admin", permissions: [] }],
    },
    owns: (t) =>
      t.kind === "site" ? t.siteId === "site-default" : t.productId === "p",
  };
  let time = now;
  const exchange = vi.fn<Exchange>(async (call) => {
    const r = JSON.parse(call.body ?? "{}") as Request;
    switch (call.path) {
      case "/health":
        return ok(health);
      case "/pair":
        return ok(success);
      case "/catalog":
        return ok({ ok: true, entries: locked ? cliCatalog : supported });
      case "/pair/revoke":
        return ok({ ok: true });
      case "/read-quota":
        return ok({
          op: r.op,
          requestId: r.requestId,
          cli: r.cli,
          ok: true,
          reading: {
            status: "unreadable",
            unreadableReason: "native_quota_unsupported",
            outputSource: "none",
            submissionBlocked: false,
            refreshedAt: new Date(now).toISOString(),
          },
        });
      case "/invoke":
        return ok({
          op: r.op,
          requestId: r.requestId,
          cli: r.cli,
          ok: true,
          modelResolution: "cli_default",
          requestedModel: null,
          suggestion: { content: "text" },
          outputSource: "native_structured",
        });
    }
  });
  const send = vi.fn<Exchange>(async (call) =>
    handler ? handler(call) : exchange(call),
  );
  const bridge = createBridge(() => live, {
    exchange: send,
    now: () => time,
    catalog: locked ? cliCatalog : supported,
  });
  const form = { value: "C".repeat(42) + "A" };
  return {
    bridge,
    live,
    form,
    send,
    exchange,
    setTime: (t: number) => {
      time = t;
    },
    calls: (path: string) =>
      send.mock.calls.map(([c]) => c).filter((c) => c.path === path),
  };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("clears the form immediately and uses canonical UTF-8 bytes on all four POSTs", async () => {
  const { bridge, form, calls } = fixture();
  const code = form.value;
  const pairing = bridge.pair(form);
  expect(form.value).toBe("");
  expect(await pairing).toEqual({ ok: true });
  expect(await bridge.catalog()).toEqual(supported);
  expect(await bridge.invoke(invoke)).toMatchObject({ ok: true });
  expect(await bridge.readQuota(quota)).toMatchObject({ ok: true });
  expect(await bridge.disconnect()).toEqual({ acknowledged: true });
  const ctx: PairSessionContext = {
    sessionEpoch: "e",
    userId: "用户",
    tenantId: "t",
    activeSiteId: "site-default",
    workspaceRole: "owner",
    siteRole: "admin",
    permissions: ["ai:generate"],
    sitePermissions: [],
    activeMode: "cli",
  };
  for (const [path, body] of Object.entries({
    "/pair": { bootstrapCode: code },
    "/invoke": invoke,
    "/read-quota": quota,
    "/pair/revoke": {},
  })) {
    const context = {
      ...ctx,
      ...(path === "/pair" ? {} : { localAccountId: success.localAccountId }),
      ...(path === "/invoke" ? { targetOwned: true as const } : {}),
    };
    const bufferModule = "node:buffer";
    const bytes = (await import(bufferModule)).Buffer.from(
      JSON.stringify(context),
      "utf8",
    ).toString("base64url");
    expect(encodeSessionContext(context)).toBe(bytes);
    expect(calls(path)).toHaveLength(1);
    expect(calls(path)[0].headers).toEqual({
      "Content-Type": "application/json",
      [SESSION_CONTEXT_HEADER]: bytes,
      ...(path === "/pair" ? {} : { [BRIDGE_TOKEN_HEADER]: success.token }),
    });
    expect(JSON.parse(calls(path)[0].body!)).toEqual(body);
  }
  for (const path of ["/health", "/catalog"])
    expect(calls(path)[0].headers).toEqual({});
});

const unsent = {
  ok: false,
  error: { code: "BRIDGE_UNAVAILABLE", delivery: "unsent" },
};
const unknown = {
  ok: false,
  error: { code: "BRIDGE_UNAVAILABLE", delivery: "unknown" },
};
const code = (code: string) => ({ ok: false, error: { code } });
it.each([
  ok({ ...health, protocolVersion: "q13c-r4" }),
  ok({ ...health, protocolVersion: undefined }),
  ok({ ...health, protocolVersion: 5 }),
  { status: 201, body: health },
  null,
])("fails closed on incompatible health %#", async (bad) => {
  const { form, send, bridge, calls } = fixture();
  await bridge.pair(form);
  send.mockImplementation(async () => {
    if (!bad) throw Error();
    return bad;
  });
  expect(await bridge.readQuota(quota)).toEqual(unsent);
  expect(bridge.state()).toBeNull();
  expect(await bridge.invoke(invoke)).toEqual(unsent);
  expect(await bridge.pair({ value: "x" })).toEqual(unsent);
  expect(calls("/pair")).toHaveLength(1);
  expect(calls("/read-quota")).toHaveLength(0);
});
it("expires at equality and rejects cross-binding replies", async () => {
  const { bridge, form, setTime, calls } = fixture();
  await bridge.pair(form);
  setTime(Date.parse(success.expiresAt));
  expect(await bridge.invoke(invoke)).toEqual(unsent);
  expect(calls("/invoke")).toHaveLength(0);
});
it.each(["", "   ", "other"])(
  "rejects explicit site %j at pairing and dispatch",
  async (id) => {
    const { bridge, form, calls } = fixture();
    expect(
      await bridge.pair(form, { kind: "site", field: "headline", siteId: id }),
    ).toEqual(code("ACCESS_DENIED"));
    expect(calls("/pair")).toHaveLength(0);
    await bridge.pair({ value: "x" });
    expect(await bridge.invoke(site, id)).toEqual(code("ACCESS_DENIED"));
    expect(calls("/invoke")).toHaveLength(0);
  },
);
it.each([undefined, "other"])(
  "never substitutes selected site %s for a legacy target",
  async (active) => {
    const { bridge, form, live } = fixture();
    live.activeSiteId = active;
    expect(await bridge.pair(form, site.prompt.target)).toEqual(
      code("ACCESS_DENIED"),
    );
    await bridge.pair({ value: "x" });
    expect(await bridge.invoke(site)).toEqual(code("ACCESS_DENIED"));
  },
);
it("separates workspace, matching site without role and quota authority", async () => {
  const { bridge, form, live, calls } = fixture();
  live.session.role = "viewer";
  live.session.permissions = [];
  live.session.siteRoles = [
    { siteId: "site-default", permissions: ["ai:generate"] },
    { siteId: "else", role: "owner", permissions: [] },
  ];
  await bridge.pair(form, site.prompt.target);
  expect(await bridge.invoke(invoke)).toEqual(code("ACCESS_DENIED"));
  expect(await bridge.readQuota(quota)).toEqual(code("ACCESS_DENIED"));
  expect(await bridge.invoke(site)).toMatchObject({ ok: true });
  expect(await bridge.invoke(site)).toEqual(code("INVALID_REQUEST"));
  expect(calls("/invoke")).toHaveLength(1);
});
it("allows quota without generation and rejects unowned targets", async () => {
  const { bridge, form, live } = fixture();
  live.session.permissions = [];
  await bridge.pair(form);
  expect(await bridge.invoke(invoke)).toEqual(code("ACCESS_DENIED"));
  expect(await bridge.readQuota(quota)).toMatchObject({ ok: true });
  const x = fixture();
  x.live.owns = () => false;
  await x.bridge.pair(x.form);
  expect(await x.bridge.invoke(invoke)).toEqual(code("ACCESS_DENIED"));
});
it("locks all nine G1 entries and accepts only Q1 status", async () => {
  const { bridge, form, calls } = fixture(undefined, true);
  await bridge.pair(form);
  for (const { cli } of cliCatalog) {
    expect(await bridge.invoke({ ...invoke, cli, requestId: cli })).toEqual(
      code("CLI_NATIVE_OUTPUT_UNSUPPORTED"),
    );
    expect(
      await bridge.readQuota({ ...quota, cli, requestId: "q" + cli }),
    ).toMatchObject({
      ok: true,
      reading: { unreadableReason: "native_quota_unsupported" },
    });
  }
  expect(calls("/invoke")).toHaveLength(0);
});
it.each([{ model: "foreign" }, { reasoningEffort: "high" }])(
  "checks B5 before selection for %j",
  async (selection) => {
    const { bridge, form, calls } = fixture(undefined, true);
    await bridge.pair(form);
    expect(await bridge.invoke({ ...invoke, ...selection })).toEqual(
      code("CLI_NATIVE_OUTPUT_UNSUPPORTED"),
    );
    expect(calls("/invoke")).toHaveLength(0);
  },
);
async function pairedWithReading() {
  const f = fixture();
  await f.bridge.pair(f.form);
  const cards = createQuota(f.bridge);
  f.send.mockImplementation(async (c) =>
    c.path === "/read-quota"
      ? ok({
          requestId: JSON.parse(c.body!).requestId,
          op: "readQuota",
          cli: "hermes",
          ok: true,
          reading: {
            outputSource: "native_structured",
            refreshedAt: new Date(now).toISOString(),
            submissionBlocked: false,
            windows: [
              {
                status: "ok",
                window: "day",
                usage: { value: 25, unit: "%" },
                remaining: { value: 75, unit: "%" },
              },
            ],
          },
        })
      : f.exchange(c),
  );
  await cards.refresh("hermes");
  expect(cards.card("hermes").status).toBe("windows");
  return { ...f, cards };
}
it("denies health 403 without dispatch or losing the pairing or sibling readings", async () => {
  const { bridge, cards, calls, send } = await pairedWithReading();
  const reset = vi.fn();
  bridge.onReset(reset);
  const sibling = cards.card("hermes");
  const paired = bridge.state();
  send.mockResolvedValueOnce({ status: 403, body: {} });
  expect(await bridge.invoke(invoke)).toEqual({
    ...code("ACCESS_DENIED"), status: 403, delivery: "unsent",
  });
  expect(calls("/invoke")).toHaveLength(0);
  send.mockResolvedValueOnce({ status: 403, body: {} });
  await cards.refresh("codex");
  expect(calls("/read-quota")).toHaveLength(1);
  expect(renderToStaticMarkup(createElement(QuotaReading, { card: cards.card("codex") })))
    .toBe(`<p role="alert">${renderToStaticMarkup(createElement(Icon, { name: "alert", size: 14 }))}${bridgeCopy.denied}</p>`);
  expect(cards.card("hermes")).toBe(sibling);
  expect(bridge.state()).toEqual(paired);
  expect(reset).not.toHaveBeenCalled();
  expect(calls("/pair/revoke")).toHaveLength(0);
  expect((await bridge.invoke({ ...invoke, requestId: "a".repeat(32) })).ok).toBe(true);
  expect(calls("/pair")).toHaveLength(1);
  cards.dispose();
});
it.each(["/catalog", "/read-quota", "/invoke"])(
  "preserves pairing and sibling cards on %s 403",
  async (path) => {
    const { bridge, cards, calls, send, exchange } = await pairedWithReading();
    const paired = bridge.state();
    expect(paired).not.toBeNull();
    const reset = vi.fn();
    bridge.onReset(reset);
    const sibling = cards.card("hermes");
    send.mockImplementation(async (c) =>
      c.path === path
        ? { status: 403, body: code("ACCESS_DENIED") }
        : exchange(c),
    );
    if (path === "/catalog") {
      expect(await bridge.catalog()).toBeNull();
    } else if (path === "/invoke") {
      expect(await bridge.invoke(invoke)).toMatchObject({
        ...code("ACCESS_DENIED"),
        status: 403,
      });
    } else {
      await cards.refresh("codex");
      const card = cards.card("codex");
      expect(card).toMatchObject({ error: { status: 403 } });
      expect(renderToStaticMarkup(createElement(QuotaReading, { card }))).toBe(
        `<p role="alert">${renderToStaticMarkup(createElement(Icon, { name: "alert", size: 14 }))}${bridgeCopy.denied}</p>`,
      );
    }
    expect(bridge.state()).toEqual(paired);
    expect(bridge.peek()).toEqual(paired);
    expect(cards.card("hermes")).toBe(sibling);
    expect(reset).not.toHaveBeenCalled();
    expect(calls("/pair/revoke")).toHaveLength(0);
    cards.dispose();
  },
);
it("clears pairing and readings on /read-quota 401", async () => {
  const { bridge, cards, send, exchange } = await pairedWithReading();
  send.mockImplementation(async (c) =>
    c.path === "/read-quota"
      ? { status: 401, body: code("ACCESS_DENIED") }
      : exchange(c),
  );
  await cards.refresh("codex");
  expect(bridge.state()).toBeNull();
  expect(bridge.peek()).toBeNull();
  await bridge.pair({ value: "C".repeat(42) + "A" });
  expect(cards.card("hermes").status).toBe("idle");
  cards.dispose();
});
it("checks B1-B3, UTF-8 size, exact S1 and synthetic supported B7 before sending", async () => {
  const { bridge, form, calls } = fixture();
  await bridge.pair(form);
  let n = 0;
  for (const patch of [
    { cli: "bad\n" },
    { model: "bad\t" },
    { requestId: "x\x7f" },
    { reasoningEffort: "a\r" },
    {
      prompt: {
        ...invoke.prompt,
        target: { ...invoke.prompt.target, productId: "bad\x00" },
      },
    },
    { headers: {} },
    { model: undefined },
    { op: "readQuota" },
  ]) {
    expect(
      await bridge.invoke({
        ...invoke,
        requestId: String(++n),
        ...patch,
      } as Invoke),
    ).toEqual(code("INVALID_REQUEST"));
  }
  expect(
    await bridge.invoke({ ...invoke, cli: "other" } as unknown as Invoke),
  ).toEqual(code("CLI_UNSUPPORTED"));
  expect(
    await bridge.invoke({
      ...invoke,
      prompt: {
        ...invoke.prompt,
        target: {
          kind: "product",
          productId: "界".repeat(1400),
          field: "seoTitle",
        },
      },
    }),
  ).toEqual(code("BRIDGE_BODY_TOO_LARGE"));
  for (const model of ["", " Test", "test", "foreign", "Test "])
    expect(
      await bridge.invoke({ ...invoke, model, requestId: String(++n) }),
    ).toEqual(code("LLM_MODEL_NOT_ALLOWED"));
  for (const pair of [
    { model: "Test", reasoningEffort: "low" },
    { reasoningEffort: "high" },
  ])
    expect(
      await bridge.invoke({ ...invoke, ...pair, requestId: String(++n) }),
    ).toEqual(code("CLI_REASONING_EFFORT_NOT_ALLOWED"));
  expect(calls("/invoke")).toHaveLength(0);
  await bridge.invoke({ ...invoke, model: "Test", reasoningEffort: "high" });
  expect(JSON.parse(calls("/invoke")[0].body!)).toMatchObject({
    model: "Test",
    reasoningEffort: "high",
  });
});
it.each([
  [400, "INVALID_REQUEST"],
  [401, "ACCESS_DENIED"],
  [403, "ACCESS_DENIED"],
  [404, "INVALID_REQUEST"],
  [405, "INVALID_REQUEST"],
  [413, "BRIDGE_BODY_TOO_LARGE"],
  [415, "INVALID_REQUEST"],
  [422, "LLM_MODEL_NOT_ALLOWED"],
  [422, "CLI_REASONING_EFFORT_NOT_ALLOWED"],
  [422, "CLI_NATIVE_OUTPUT_UNSUPPORTED"],
  [429, "CLI_CONCURRENCY_LIMITED"],
  [499, "CLI_CANCELLED"],
  [502, "CLI_OUTPUT_SCHEMA_INVALID"],
  [502, "CLI_OUTPUT_TOO_LARGE"],
  [502, "CLI_PROCESS_ERROR"],
  [502, "CLI_NOT_AUTHENTICATED"],
  [503, "CLI_NOT_INSTALLED"],
  [504, "CLI_TIMEOUT"],
] as const)("maps HTTP %i %s", async (status, name) => {
  const f = fixture();
  await f.bridge.pair(f.form);
  const error =
    name === "CLI_OUTPUT_SCHEMA_INVALID"
      ? { code: name, failedCheck: "max_length" }
      : { code: name };
  f.send.mockImplementation(async (c) =>
    c.path === "/health"
      ? ok(health)
      : {
          status,
          body: {
            ok: false,
            error,
            ...(status >= 422
              ? { op: "invoke", cli: invoke.cli, requestId: invoke.requestId }
              : {}),
          },
        },
  );
  expect(await f.bridge.invoke(invoke)).toMatchObject({
    ok: false,
    error,
    status,
    ...([499, 504].includes(status) ? { delivery: "unknown" } : {}),
  });
  expect(f.calls("/invoke")).toHaveLength(1);
  expect(!!f.bridge.state()).toBe(status !== 401);
});
it.each(["id", "op", "cli", "model", "malformed", "transport"])(
  "drops %s reply without retry",
  async (kind) => {
    const f = fixture();
    await f.bridge.pair(f.form);
    f.send.mockImplementation(async (call) => {
      if (call.path === "/health") return ok(health);
      if (kind === "transport") throw Error();
      const r = await f.exchange(call);
      return ok(
        kind === "malformed"
          ? null
          : {
              ...(r.body as object),
              [kind === "id"
                ? "requestId"
                : kind === "model"
                  ? "requestedModel"
                  : kind]: "bad",
            },
      );
    });
    expect(await f.bridge.invoke(invoke)).toEqual(unknown);
    expect(f.calls("/invoke")).toHaveLength(1);
  },
);
function defer<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
function paused(path: string) {
  const f = fixture();
  const entered = defer<void>();
  const resume = defer<void>();
  f.send.mockImplementation(async (c) => {
    if (c.path === path) {
      entered.resolve();
      await resume.promise;
    }
    return f.exchange(c);
  });
  return { ...f, entered: entered.promise, resume: () => resume.resolve() };
}
it("P7 and OQ-C3 suppress logs, persistence, cloud fallback and late success even if transport ignores abort", async () => {
  const trap = vi.fn(() => {
    throw Error();
  });
  for (const key of ["fetch", "localStorage", "sessionStorage", "indexedDB"])
    vi.stubGlobal(key, key === "fetch" ? trap : new Proxy({}, { get: trap }));
  const logs = (
    ["log", "debug", "info", "warn", "error", "trace"] as const
  ).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
  const f = paused("/invoke");
  await f.bridge.pair(f.form);
  const ctrl = new AbortController();
  const task = f.bridge.invoke(invoke, undefined, ctrl.signal);
  await f.entered;
  ctrl.abort();
  expect(await task).toEqual(unknown);
  expect(await f.bridge.invoke(invoke, undefined, ctrl.signal)).toEqual(unsent);
  expect(f.calls("/invoke")[0].signal.aborted).toBe(true);
  expect(f.calls("/pair/revoke")).toHaveLength(0);
  f.resume();
  for (const requestId of ["two", "three"])
    expect(await f.bridge.invoke({ ...invoke, requestId })).toMatchObject({
      ok: true,
    });
  expect(await f.bridge.readQuota(quota)).toMatchObject({ ok: true });
  expect(await f.bridge.invoke(invoke)).toEqual(code("INVALID_REQUEST"));
  expect(trap).not.toHaveBeenCalled();
  for (const log of logs) expect(log).not.toHaveBeenCalled();
});
it.each([
  "disconnect",
  "logout",
  "replacement",
  "user",
  "tenant",
  "site",
  "account",
  "role",
  "siteRole",
  "permission",
  "sitePermission",
  "mode",
])(
  "tears down synchronously on %s with independent old context",
  async (reason) => {
    const f = paused("/invoke");
    const { live, bridge } = f;
    await bridge.pair(f.form);
    const delivery = bridge.invoke(invoke);
    await f.entered;
    switch (reason) {
      case "disconnect":
        void bridge.disconnect();
        break;
      case "logout":
      case "mode":
        live.activeMode = reason;
        break;
      case "replacement":
        live.sessionEpoch = "new";
        break;
      case "user":
        live.session.user.id = "new";
        break;
      case "tenant":
        live.session.tenant.id = "new";
        break;
      case "site":
        live.activeSiteId = "new";
        break;
      case "account":
        live.localAccountId = "new";
        break;
      case "role":
        live.session.role = "admin";
        break;
      case "siteRole":
        live.session.siteRoles![0].role = "owner";
        break;
      case "permission":
        live.session.permissions = [];
        break;
      case "sitePermission":
        live.session.siteRoles![0].permissions = ["ai:generate"];
        break;
    }
    bridge.sync();
    expect(bridge.state()).toBeNull();
    const [old] = f.calls("/invoke"),
      [revoke] = f.calls("/pair/revoke");
    expect(old.signal.aborted).toBe(true);
    expect(revoke.signal.aborted).toBe(false);
    expect(revoke.headers[BRIDGE_TOKEN_HEADER]).toBe(success.token);
    const unpack = (s: string) =>
      JSON.parse(
        new TextDecoder().decode(
          Uint8Array.from(
            atob(s.replaceAll("-", "+").replaceAll("_", "/")),
            (c) => c.charCodeAt(0),
          ),
        ),
      );
    expect({
      ...unpack(revoke.headers[SESSION_CONTEXT_HEADER]),
      targetOwned: true,
    }).toEqual(unpack(old.headers[SESSION_CONTEXT_HEADER]));
    expect(await delivery).toEqual(unknown);
    f.resume();
    expect(await bridge.invoke(invoke)).toEqual(unsent);
  },
);
it.each(["disconnect", "replacement"])(
  "revokes a late pair after %s",
  async (kind) => {
    const f = paused("/pair");
    const p = f.bridge.pair(f.form);
    await f.entered;
    if (kind === "disconnect") await f.bridge.disconnect();
    else {
      f.live.sessionEpoch = "new";
      f.bridge.sync();
    }
    f.resume();
    expect(await p).toMatchObject({ ok: false });
    expect(f.bridge.state()).toBeNull();
    expect(f.calls("/pair/revoke")).toHaveLength(1);
  },
);
it("never confirms Row 46 after lost acknowledgement", async () => {
  const f = fixture();
  await f.bridge.pair(f.form);
  f.send.mockRejectedValueOnce(Error());
  expect(await f.bridge.disconnect()).toEqual({ acknowledged: false });
  expect(f.bridge.state()).toBeNull();
});

it("P8 rejects transitive contamination in source and every Vite chunk including lazy imports", async () => {
  const { build } = await import("vite");
  const moduleName = "node:module";
  const { isBuiltin } = await import(moduleName);
  const forbidden = (id: string) =>
    isBuiltin(id) ||
    /node:|__vite-browser-external|local-worker\/(?!cliContract(?:\.ts)?$|cliCatalog(?:\.ts)?$)/.test(
      id.replaceAll("\\", "/"),
    );
  const processApi =
    /\b(?:process\s*\.\s*(?:binding|getBuiltinModule|exit|kill|spawn)|require\s*\(\s*['"](?:node:)?child_process|__vite-browser-external)/;
  async function bundle(contaminate: boolean) {
    const seen = new Set<string>();
    const output = await build({
      configFile: false,
      envDir: false,
      logLevel: "silent",
      plugins: [
        {
          name: "pure-browser",
          enforce: "pre",
          resolveId(id) {
            if (forbidden(id)) throw Error("forbidden dependency " + id);
            if (id === "virtual:probe") return "\0probe";
          },
          load(id) {
            if (id === "\0probe") return 'export default import("node:fs")';
          },
          transform(source, id) {
            if (id.endsWith("/src/main.tsx"))
              return (
                source +
                '\nimport * as bridge from "./domain/cliBridgeClient"; import * as quota from "./domain/cliQuota"; Object.assign(globalThis, {bridge,quota});'
              );
            if (forbidden(id) || processApi.test(source))
              throw Error("forbidden dependency " + id);
            seen.add(id);
            if (contaminate && id.endsWith("/cliCatalog.ts"))
              return source + '\nimport "virtual:probe";';
            if (
              id.endsWith("/cliBridgeClient.ts") ||
              id.endsWith("/cliQuota.ts")
            )
              expect(source).not.toMatch(
                /import(?! type)[^;\n]*cloudClient|\b(generateSuggestion|batchGenerateSuggestions|getAiModels|listSuggestions|refreshTenantResources|localStorage|sessionStorage|indexedDB|console)\b/,
              );
          },
        },
      ],
      build: {
        write: false,
        minify: false,
        rollupOptions: {
          preserveEntrySignatures: "strict",
          input: [
            "index.html",
            "src/domain/cliBridgeClient.ts",
            "src/domain/cliQuota.ts",
          ],
        },
      },
    });
    const chunks = (Array.isArray(output) ? output : [output])
      .flatMap((o) => ("output" in o ? o.output : []))
      .filter((c) => c.type === "chunk");
    expect(chunks.length).toBeGreaterThan(0);
    for (const chunk of chunks) {
      expect(
        [...chunk.moduleIds, ...chunk.imports, ...chunk.dynamicImports].some(
          forbidden,
        ),
      ).toBe(false);
      expect(processApi.test(chunk.code)).toBe(false);
    }
    for (const file of [
      "cliContract",
      "cliCatalog",
      "cliQuota",
      "cliBridgeClient",
    ]) {
      expect(
        [...seen].some((id) =>
          id.replaceAll("\\", "/").endsWith("/" + file + ".ts"),
        ),
      ).toBe(true);
      expect(
        chunks.some((c) =>
          c.moduleIds.some((id) =>
            id.replaceAll("\\", "/").endsWith("/" + file + ".ts"),
          ),
        ),
      ).toBe(true);
    }
  }
  await bundle(false);
  await expect(bundle(true)).rejects.toThrow(/forbidden dependency/);
}, 60000);
