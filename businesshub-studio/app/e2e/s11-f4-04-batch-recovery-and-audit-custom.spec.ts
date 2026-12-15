import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createServer } from "vite";
import { guardBrowser, startCustomStack } from "../../scripts/s11-custom-wire-stub.mjs";

test.use({serviceWorkers: "block", screenshot: "off", video: "off", trace: "off"});

const cases = [
  ["override", 200], ["adopt", 200], ["pin", 409, "PIN_REVALIDATION_REQUIRED"],
  ["consent", 403, "CUSTOM_CONSENT_REQUIRED"], ["rotation", 409, "CONFIG_UNAVAILABLE"],
  ["origin", 409, "CONFIG_UNAVAILABLE"], ["protocol", 409, "CONFIG_UNAVAILABLE"],
  ["failed discovery", 200], ["late discovery", 409, "CONFIG_UNAVAILABLE"],
  ["membership keyless", 403, "PERMISSION_DENIED"], ["membership", 403, "PERMISSION_DENIED"], ["membership during edit", 403, "PERMISSION_DENIED"],
  ["denial", 422, "OUTBOUND_DESTINATION_DENIED"], ["oversize", 413, "PROVIDER_BODY_TOO_LARGE"],
  ["failure", 502, "PROVIDER_IDENTITY_INVALID"],
] as const;

for (const [scenario, status, code] of cases) test("custom batch: " + scenario, async ({page}) => {
  test.setTimeout(60000);
  const stack = await startCustomStack(createServer);
  const {repo, calls, counts, origin, local, baseUrl, script, custom} = stack;
  try {
    await guardBrowser(page, origin, counts);
    await page.goto(origin);
    const password = randomUUID();
    const owner = await repo.registerUserWithTenant({email: "owner@fixture.example", password, displayName: "Owner", tenantName: "Offline"});
    const tenantId = owner.tenant.id;
    const email = "editor@fixture.example";
    const {userId} = await repo.upsertMemberRole({tenantId, email, password, role: "editor"});
    const actor = {tenantId, userId};
    const session = {tenant: {id: tenantId}, token: await repo.createSession(userId, tenantId), permissions: ["ai:generate"]};
    const api = async (method: string, path: string, expected: number, body?: object, as = userId) => {
      const token = as === userId ? session.token : await repo.createSession(as, tenantId);
      const response = await fetch(local + "/api/v1/tenants/" + tenantId + path, {
        method, redirect: "error", body: JSON.stringify(body),
        headers: {Authorization: "Bearer " + token, "Content-Type": "application/json", "Idempotency-Key": randomUUID()},
      });
      const result = await response.json();
      expect(response.status, path + " " + result.error?.code).toBe(expected);
      return result;
    };
    const ws = await repo.getWorkspace(tenantId);
    const products = ws.state.products.slice(0, 3);
    for (const product of products) {
      product.description = "";
      product.seoTitle = product.name;
      product.status = "ready";
    }
    await repo.saveWorkspace({tenantId, actorId: owner.user.id, state: {...ws.state, products}, eventType: "seed", traceId: randomUUID()});
    if (scenario === "oversize") {
      // Inject a post-validation fixture: normal product names cannot reach the transport limit.
      const read = repo.getWorkspace.bind(repo);
      repo.getWorkspace = async (id: string) => {
        const snapshot = await read(id);
        snapshot.state.products[1].name = "x".repeat(6 * 1024 * 1024);
        return snapshot;
      };
    }
    await custom({tenantId, userId: owner.user.id}, {kind: "policy", enabled: true, ceilingMicros: null, timezone: "UTC"});
    const keyless = scenario === "consent" || scenario === "membership keyless";
    const initial = randomUUID();
    const candidate = randomUUID();
    const model = "uncatalogued-custom";
    const config = {name: "Offline", protocol: "openai-compatible", defaultModelId: model,
      baseUrl: keyless ? "http://127.0.0.1:" + stack.ports[0] : baseUrl, supportsReasoningEffort: true};
    const {configRef} = await custom(actor, {kind: "create", ...config, apiKey: keyless ? null : initial});
    const ref = {configRef, revision: 1};
    const path = "/ai/custom-configs/" + configRef + "/1";
    await api("POST", path + "/consent", 200, {category: "products"});
    const input = {fields: ["description"], maxProducts: 3};
    const override = scenario === "override" || scenario === "pin";
    const choice = override ? {model: "outside-list", reasoningEffort: "high"} : {model: ""};
    const selection = override ? {...ref, ...choice} : ref;
    const removed = scenario.startsWith("membership");
    const paused = scenario === "consent" || scenario === "pin";
    const replacement = ["rotation", "origin", "protocol"].includes(scenario);
    const row = () => repo.db.prepare("SELECT * FROM custom_ai_configs WHERE config_ref=?").get(configRef);
    const resolves = async (revision: number, value: string) =>
      expect((await custom(actor, {kind: "resolve", configRef, revision})).apiKey === value).toBe(true);
    if (removed) {
      expect(await api("GET", "/ai/custom-configs", 200, undefined, owner.user.id)).toEqual({rows: []});
      expect((await api("GET", path, 403, undefined, owner.user.id)).error.code).toBe("PERMISSION_DENIED");
    }
    const preferences: string[] = [];
    const operation = repo.customAi.bind(repo);
    repo.customAi = (request, keys) => {
      const kind = request.action.kind;
      if (kind === "pin" || kind === "clearPin") preferences.push(kind + ":" + calls.length);
      return operation(request, keys);
    };
    if (scenario === "override") {
      for (const extra of [{baseUrl}, {apiKey: randomUUID()}, {provider: "mock"}, {unknown: true}]) {
        const result = await api("POST", "/suggestions/batch-generate", 422, {...input, ...selection, ...extra});
        expect(result.error.code).toBe("VALIDATION_FAILED");
      }
      expect(calls).toHaveLength(0);
      expect(preferences).toEqual([]);
    }

    // Interleave only after the real first suggestion commits, before queued admission.
    const persist = repo.createSuggestion.bind(repo);
    let saved = 0;
    repo.createSuggestion = async (...args) => {
      const item = await persist(...args);
      if (++saved !== 1) return item;
      expect(preferences).toEqual([override ? "pin:0" : "clearPin:0"]);
      if (scenario === "adopt" || scenario === "pin") {
        expect(await api("PATCH", path, 200, {defaultModelId: "updated-default"})).toMatchObject({revision: 2});
      }
      if (scenario === "consent") {
        await custom(actor, {kind: "edit", ...ref, ...config, protocol: "anthropic-messages", apiKey: null});
      }
      if (removed) {
        if (scenario === "membership during edit") await custom(actor, {kind: "beginEdit", ...ref});
        await repo.removeMembership(tenantId, userId);
        expect(row()).toBeUndefined();
      }
      if (scenario === "denial") script.denyDestination = true;
      if (scenario === "failure") script.identity = "missing";
      if (replacement || scenario.endsWith("discovery")) {
        const change = scenario === "origin" ? {baseUrl: "https://gateway-4.example"}
          : scenario === "protocol" ? {protocol: "anthropic-messages"} : {};
        const before = row();
        if (Object.keys(change).length) {
          expect((await api("PATCH", path, 422, change)).error.code).toBe("CREDENTIAL_REENTRY_REQUIRED");
          expect(calls).toHaveLength(1);
        }
        const entered = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        script.discoveryGate = {enter: entered.resolve, release: release.promise};
        const late = scenario === "late discovery";
        if (!replacement && !late) script.list = "malformed";
        const pending = api("PATCH", path, replacement ? 200 : late ? 409 : 502, {...change, apiKey: candidate});
        try {
          await Promise.race([entered.promise, pending.then(() => { throw Error("Discovery missed gate"); })]);
          expect(row()).toEqual(before);
          await resolves(1, initial);
          if (late) await api("DELETE", path, 200);
        } finally {
          release.resolve();
        }
        const result = await pending;
        expect(calls[1]).toMatchObject({action: "list", authenticated: true,
          hostname: scenario === "origin" ? "gateway-4.example" : "custom.example",
          protocol: scenario === "protocol" ? "anthropic-messages" : config.protocol});
        if (replacement) {
          expect(result).toMatchObject({revision: 2});
          await resolves(2, candidate);
          await expect(custom(actor, {kind: "resolve", ...ref})).rejects.toThrow("CONFIG_UNAVAILABLE");
        } else if (late) {
          expect(result.error.code).toBe("CONFIG_UNAVAILABLE");
          expect(row()).toBeUndefined();
        } else {
          expect(result.error.code).toBe("PROVIDER_MODEL_LIST_INVALID");
          expect(row()).toEqual(before);
          await resolves(1, initial);
        }
        expect(await stack.dbContains(tenantId)).toBe(true);
        expect(await stack.dbContains(candidate)).toBe(false);
      }
      return item;
    };

    const posts: object[] = [];
    page.on("request", request => {
      if (request.url().endsWith("/suggestions/batch-generate")) posts.push(request.postDataJSON());
    });
    const clientPath = "/src/domain/cloudClient.ts";
    const batch = (pick: object) => page.evaluate(async ({session, input, pick, clientPath}) => {
      const client = await import(clientPath);
      return client.batchGenerateCustomSuggestions(session, input, {...pick, baseUrl: "excluded", apiKey: "excluded"},
        new AbortController().signal);
    }, {session, input, pick, clientPath});
    const result = await batch(selection);
    const completed = status === 200 ? 3 : 1;
    expect(posts).toEqual([{...input, ...selection}]);
    expect(result).toMatchObject({statusCode: status, state: paused ? "paused" : code ? "halted" : "completed",
      createdCount: completed, ...(code && {error: {code}})});
    expect(preferences).toEqual([override ? "pin:0" : "clearPin:0"]);
    const suggestions = () => repo.listSuggestions(tenantId, 50);
    const first = await suggestions();
    expect(first).toHaveLength(completed);
    expect(first.map(item => item.target.productId).sort()).toEqual(products.slice(0, completed).map(p => p.id).sort());
    if (removed) expect(result.suggestions).toBeUndefined();
    else expect(result.suggestions.map(item => item.id).sort()).toEqual(first.map(item => item.id).sort());
    const generations = () => calls.filter(call => call.action === "generate");
    expect(generations()).toHaveLength(scenario === "failure" ? 2 : completed);
    expect(calls).toHaveLength(generations().length + Number(replacement || scenario.endsWith("discovery")));
    if (replacement) expect(result.causes).toEqual(["credential_replaced"]);
    if (scenario === "late discovery") expect(result.causes).toEqual(["revoked"]);
    if (scenario === "failed discovery") {
      for (const call of generations().slice(1)) {
        expect(call).toMatchObject({authenticated: true, sameCredential: false, matchesFirst: true});
      }
      expect(calls[1].matchesFirst).toBe(false);
    }
    if (scenario === "override") {
      for (const call of calls) expect(call).toMatchObject({model: choice.model, reasoningEffort: "high"});
      expect((await batch(ref)).createdCount).toBe(3);
      expect(posts[1]).toEqual({...input, ...ref});
      expect(calls.slice(3).map(call => [call.model, call.reasoningEffort])).toEqual(Array(3).fill([model, undefined]));
      expect(preferences).toEqual(["pin:0", "clearPin:3"]);
    }
    if (scenario === "adopt") {
      expect(calls.map(call => call.model)).toEqual([model, "updated-default", "updated-default"]);
      expect((await custom(actor, {kind: "settings", configRef, revision: 2})).consentCategories).toEqual(["products"]);
    }
    if (paused) {
      const resumed = await page.evaluate(async ({clientPath, session, choice, result, keyless}) => {
        const client = await import(clientPath);
        const selector = await import("/src/domain/modelSelectorCustom.ts");
        const signal = new AbortController().signal;
        const [fresh] = await client.customSettingsClient(session, signal).list(true);
        const workspace = await client.fetchWorkspace(session);
        const progress = {state: result.state, pause: keyless ? "consent" : "pin", choice, tone: "warm",
          reviewedRevision: 2, reviewedRecipient: fresh, renewConsent: keyless, items: result.suggestions,
          targets: selector.batchTargets(workspace.state.products), workspaceRevision: workspace.revision, createdCount: 1};
        if (!selector.canResumeBatch(progress, workspace.revision, fresh.revision)) throw Error("Unexpected revision");
        const resume = approved => selector.resumeCustomBatch(session, fresh, progress, approved, signal, () => true, () => {});
        if (keyless && await resume(false)) throw Error("Resumed without approval");
        return resume(true);
      }, {clientPath, session, choice, result, keyless});
      expect(resumed).toMatchObject({state: "completed", createdCount: 3});
      expect(resumed.items.map(item => item.target.productId)).toEqual(products.map(p => p.id));
      expect(await suggestions()).toHaveLength(3);
      expect(calls).toHaveLength(3);
      for (const call of calls.slice(1)) expect(call).toMatchObject(keyless
        ? {model, protocol: "anthropic-messages", authenticated: false} : {model: choice.model, reasoningEffort: "high"});
    }
    if (removed) {
      const simultaneous = scenario === "membership during edit";
      expect(result.causes).toEqual(simultaneous ? ["membership_removed", "non_halting_edit"]
        : keyless ? ["membership_removed", "keyless"] : ["membership_removed"]);
      expect((await repo.upsertMemberRole({tenantId, email, role: "editor"})).userId).toBe(userId);
      expect((await custom(actor, {kind: "list"})).rows).toEqual([]);
      await expect(custom(actor, {kind: "resolve", ...ref})).rejects.toThrow("CONFIG_UNAVAILABLE");
      expect(row()).toBeUndefined();
      expect(calls).toHaveLength(1);
    }

    if (removed || scenario === "adopt") {
      const all = (sql: string) => repo.db.prepare(sql).all();
      const history = () => ({
        attempts: all("SELECT * FROM ai_attempts ORDER BY id"),
        entries: all("SELECT * FROM custom_ai_batch_entries ORDER BY item_index"),
        refs: all("SELECT * FROM custom_ai_attempt_refs ORDER BY attempt_id"),
      });
      const immutable = history();
      const opaque = expect.stringMatching(/^[a-f0-9]{32}$/);
      expect(immutable.attempts).toHaveLength(completed);
      expect(immutable.refs).toHaveLength(completed);
      expect(immutable.entries).toHaveLength(completed);
      for (const [index, entry] of immutable.entries.entries()) {
        expect(entry).toEqual({batch_ref: opaque, item_index: index, audit_ref: opaque});
        expect(entry.batch_ref).toBe(immutable.entries[0].batch_ref);
      }
      for (const attempt of immutable.attempts) expect(attempt).toMatchObject({model: "custom", status: "succeeded"});
      for (const value of [model, "updated-default", config.baseUrl, initial, candidate]) {
        expect(JSON.stringify(immutable).includes(value)).toBe(false);
      }
      const links = all("SELECT b.item_index,a.*,t.created_at FROM custom_ai_batch_entries b JOIN custom_ai_attempt_refs r USING(audit_ref) JOIN ai_attempts t ON t.id=r.attempt_id JOIN custom_ai_audit a USING(audit_ref) ORDER BY b.item_index");
      expect(links).toHaveLength(completed);
      for (const [i, link] of links.entries()) {
        const id = i ? "updated-default" : model;
        expect(link).toMatchObject({item_index: i, revision: i ? 2 : 1, endpoint_origin: config.baseUrl, requested_id: id, returned_id: id});
        expect(Date.parse(link.expires_at) - Date.parse(link.created_at)).toBe(90 * 86400000);
      }
      if (removed) {
        const retired = all("SELECT * FROM custom_ai_audit WHERE retirement_cause IS NOT NULL");
        expect(retired).toHaveLength(1);
        expect(retired[0]).toMatchObject({config_ref: configRef, retirement_cause: "membership_removed",
          secondary_cause: scenario === "membership during edit" ? "non_halting_edit" : keyless ? "keyless" : null});
        expect(Math.abs(Date.parse(retired[0].expires_at) - Date.now() - 90 * 86400000)).toBeLessThan(60000);
        const admin = await repo.upsertMemberRole({tenantId, email: "admin@fixture.example", role: "admin", password});
        const audit = (id: string) => api("GET", "/ai/custom-audit", 200, undefined, id);
        const view = await audit(owner.user.id);
        expect(await audit(admin.userId)).toEqual(view);
        await api("GET", "/ai/custom-audit", 403, undefined, (await repo.upsertMemberRole({
          tenantId, email: "viewer@fixture.example", role: "viewer", password})).userId);
        expect(view).toEqual({rows: expect.arrayContaining([model, null].map(id => ({
          audit_ref: opaque, config_ref: configRef, endpoint_origin: config.baseUrl, requested_id: id, returned_id: id, identity_status: null,
        })))});
        expect(view.rows).toHaveLength(2);
        // Age only the expiring metadata, then exercise the real read filter and maintenance sweep.
        repo.db.prepare("UPDATE custom_ai_audit SET expires_at=?").run(new Date(Date.now() - 1000).toISOString());
        expect(await audit(admin.userId)).toEqual({rows: []});
        await repo.listListingSourceTenants();
        expect(all("SELECT * FROM custom_ai_audit")).toEqual([]);
        expect(history()).toEqual(immutable);
      }
    }
  } finally {
    try { await page.close(); } finally { await stack.shutdown(); }
    console.log("[s11-f4-egress]", scenario, ...Object.entries(counts).map(([key, n]) => key + "=" + n));
    expect(counts).toMatchObject({browserExternal: 0, realHostAttempts: 0, nonLoopbackRejected: 0});
    expect(calls).toHaveLength(counts.sends);
  }
});
