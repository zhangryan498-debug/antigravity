import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { expect, it, vi } from "vitest";
import { createBusinessHubServer } from "../src/app.js";
import { SqliteRepository } from "../src/db/repository.js";
import { CustomTestAction } from "../src/modules/ai/acceptance.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const start = Date.parse("2026-01-01T00:00:00.000Z");
const day = 86_400_000;
const empty = { lastResult: null, expiresAt: null, expiresInMs: null };
const outcome = {
  testPassed: true,
  requestedModel: "alpha",
  returnedModel: "alpha",
  identityStatus: "verified",
  usageStatus: "absent",
  spendCalculated: false,
};

async function fixture() {
  let now = start;
  const clock = vi.fn(() => now);
  const repo = new SqliteRepository();
  const keys = { activeVersion: "1", keys: { "1": randomUUID() } };
  const wire = outboundFixture({
    chunks: [
      Buffer.from(JSON.stringify({ model: "alpha", choices: [{ message: { content: '{"ok":true}' } }] })),
    ],
  });
  const request = (...args: Parameters<typeof wire.request>) => {
    const req = wire.request(...args);
    queueMicrotask(() => req.emit("finish"));
    return req;
  };
  const transport = {
    lookup: wire.lookup,
    httpsRequest: request as unknown as typeof import("node:https").request,
    httpRequest: request as unknown as typeof import("node:http").request,
  };
  const options = { repo, aiCredentialKeys: keys, customTestTransport: transport, customTestNow: clock };
  const server = createBusinessHubServer(options);
  const { tenant, user } = await repo.registerUserWithTenant({
    email: "expiry@fixture.invalid",
    password: randomUUID(),
    displayName: "Owner",
    tenantName: "Expiry",
  });
  const actor = { tenantId: tenant.id, userId: user.id };
  await repo.customAi({
    ...actor,
    action: { kind: "policy", enabled: true, timezone: "UTC", ceilingMicros: null },
  });
  const created = await repo.customAi(
    {
      ...actor,
      action: {
        kind: "create",
        name: "Gateway",
        protocol: "openai-compatible",
        baseUrl: "https://gateway.example",
        apiKey: randomUUID(),
      },
    },
    keys,
  );
  const ref = String(created.configRef);
  const token = await repo.createSession(user.id, tenant.id);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const path = (tenantId = tenant.id, revision = 1) =>
    `${root}/api/v1/tenants/${tenantId}/ai/custom-configs/${ref}/${revision}/test`;
  const send = async (method: "GET" | "POST", url = path(), extra: RequestInit = {}) => {
    const response = await fetch(url, {
      method,
      ...extra,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...extra.headers },
      ...(method === "POST"
        ? { body: extra.body ?? JSON.stringify({ model: "alpha", confirmed: true }) }
        : {}),
    });
    return { status: response.status, body: await response.json() };
  };
  const close = async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
    await repo.close();
  };
  return {
    repo,
    keys,
    actor,
    ref,
    token,
    clock,
    transport,
    path,
    send,
    close,
    setNow: (value: number) => {
      now = value;
    },
  };
}

it("returns the null triple for an absent result", async () => {
  const f = await fixture();
  try {
    expect(await f.send("GET")).toEqual({ status: 200, body: empty });
  } finally {
    await f.close();
  }
});

it("returns a passing result and exact UTC expiry with bounded integer duration", async () => {
  const f = await fixture();
  try {
    const post = await f.send("POST");
    expect(post).toEqual({ status: 200, body: outcome });
    const get = await f.send("GET");
    expect(get).toEqual({
      status: 200,
      body: { lastResult: post.body, expiresAt: new Date(start + day).toISOString(), expiresInMs: day },
    });
    expect(Number.isInteger(get.body.expiresInMs)).toBe(true);
    expect(get.body.expiresInMs).toBeGreaterThanOrEqual(1);
    expect(get.body.expiresInMs).toBeLessThanOrEqual(day);
  } finally {
    await f.close();
  }
});

it("keeps the expiry at hour 23 and reads do not extend it", async () => {
  const f = await fixture();
  try {
    const post = await f.send("POST");
    expect(post).toEqual({ status: 200, body: outcome });
    f.setNow(start + 23 * 3_600_000);
    for (let i = 0; i < 2; i++)
      expect(await f.send("GET")).toEqual({
        status: 200,
        body: {
          lastResult: post.body,
          expiresAt: new Date(start + day).toISOString(),
          expiresInMs: 3_600_000,
        },
      });
    f.setNow(start + 23 * 3_600_000 + 1);
    expect((await f.send("GET")).body.expiresInMs).toBe(3_599_999);
  } finally {
    await f.close();
  }
});

it.each([day, day + 1])("expires at offset %i", async (offset) => {
  const f = await fixture();
  try {
    expect(await f.send("POST")).toEqual({ status: 200, body: outcome });
    f.setNow(start + offset);
    expect(await f.send("GET")).toEqual({ status: 200, body: empty });
  } finally {
    await f.close();
  }
});

it("returns null metadata after a revision change", async () => {
  const f = await fixture();
  try {
    await f.send("POST");
    await f.repo.customAi(
      {
        ...f.actor,
        action: {
          kind: "edit",
          configRef: f.ref,
          revision: 1,
          name: "Changed",
          protocol: "openai-compatible",
          baseUrl: "https://gateway.example",
        },
      },
      f.keys,
    );
    expect(await f.send("GET", f.path(f.actor.tenantId, 2))).toEqual({ status: 200, body: empty });
  } finally {
    await f.close();
  }
});

it("does not disclose a result to another tenant", async () => {
  const f = await fixture();
  try {
    await f.send("POST");
    const other = await f.repo.registerUserWithTenant({
      email: "other@fixture.invalid",
      password: randomUUID(),
      displayName: "Other",
      tenantName: "Other",
    });
    const token = await f.repo.createSession(other.user.id, other.tenant.id);
    const result = await f.send("GET", f.path(other.tenant.id), {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(result).toMatchObject({ status: 409, body: { error: { code: "CONFIG_UNAVAILABLE" } } });
  } finally {
    await f.close();
  }
});

it("preserves POST and CustomTestAction.lastResult shapes", async () => {
  const f = await fixture();
  try {
    const post = await f.send("POST");
    expect(post).toEqual({ status: 200, body: outcome });
    const action = new CustomTestAction(f.repo, f.transport, f.clock);
    const result = await action.run(
      f.actor,
      { configRef: f.ref, revision: 1, model: "alpha", confirmed: true },
      f.keys,
    );
    expect(result).toEqual(outcome);
    expect(await action.lastResult(f.actor, f.ref, 1)).toEqual(result);
  } finally {
    await f.close();
  }
});

it("samples the injected clock once per GET", async () => {
  const f = await fixture();
  try {
    await f.send("POST");
    f.clock.mockClear();
    await f.send("GET");
    expect(f.clock).toHaveBeenCalledTimes(1);
  } finally {
    await f.close();
  }
});

it("does not accept client clock overrides from headers, query, or POST body", async () => {
  const f = await fixture();
  try {
    const invalid = await f.send("POST", f.path(), {
      body: JSON.stringify({ model: "alpha", confirmed: true, now: start + day }),
    });
    expect(invalid).toMatchObject({ status: 422, body: { error: { code: "VALIDATION_FAILED" } } });
    expect((await f.send("GET")).body.lastResult).toBeNull();
    expect(await f.send("POST")).toEqual({ status: 200, body: outcome });
    const query = await f.send("GET", `${f.path()}?now=${start + day}`);
    expect(query).toMatchObject({ status: 422, body: { error: { code: "INVALID_AI_CONTEXT" } } });
    const header = await f.send("GET", f.path(), { headers: { "x-custom-test-now": String(start + day) } });
    expect(header).toEqual({
      status: 200,
      body: { lastResult: outcome, expiresAt: new Date(start + day).toISOString(), expiresInMs: day },
    });
  } finally {
    await f.close();
  }
});
