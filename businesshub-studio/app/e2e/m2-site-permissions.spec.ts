import {
  test,
  expect,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from "@playwright/test";

/**
 * M2-S9 (a1-converged.md L155): restricted member against the REAL backend.
 *
 * Two clients: the owner (one browser context) creates three sites and grants
 * a tenant viewer "viewer" on Site A and "editor" on Site B; Site C is never
 * granted. The member signs in through the UI in a second, isolated context.
 * Every view the member can reach must show A and B and never leak anything
 * about C (zero hidden references). Revoking B removes it at once.
 */

const API = "/api/v1";
const PASS = "FixturePass!2026";
const SESSION_KEY = "businesshub-cloud-session:v1";

interface Owner {
  token: string;
  tenantId: string;
  userId: string;
}
interface SiteRole {
  siteId: string;
  role?: string;
  permissions: string[];
}
interface Me {
  role: string;
  permissions: string[];
  siteRoles: SiteRole[];
}

const tag = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const auth = (token: string, extra: Record<string, string> = {}) => ({
  authorization: `Bearer ${token}`,
  ...extra,
});

async function ok<T>(res: APIResponse, status = 200): Promise<T> {
  expect(res.status(), await res.text()).toBe(status);
  return (await res.json()) as T;
}

async function registerOwner(request: APIRequestContext, id: string): Promise<Owner> {
  const body = await ok<{ token: string; tenant: { id: string }; user: { id: string } }>(
    await request.post(`${API}/auth/register`, {
      data: {
        email: `m2s9-owner-${id}@fixture.example`,
        password: PASS,
        displayName: "M2S9 Owner",
        tenantName: `M2S9 ${id.slice(-6)}`,
      },
    }),
    201,
  );
  return { token: body.token, tenantId: body.tenant.id, userId: body.user.id };
}

async function createSite(request: APIRequestContext, owner: Owner, name: string) {
  const body = await ok<{ site: { id: string; slug: string } }>(
    await request.post(`${API}/tenants/${owner.tenantId}/sites`, {
      headers: auth(owner.token, { "Idempotency-Key": `m2s9-${name}` }),
      data: { name },
    }),
    201,
  );
  return body.site;
}

function grantUrl(owner: Owner, siteId: string, memberId: string) {
  return `${API}/tenants/${owner.tenantId}/sites/${encodeURIComponent(siteId)}/members/${encodeURIComponent(memberId)}/role`;
}

async function grantRevision(request: APIRequestContext, owner: Owner, siteId: string, memberId: string) {
  const body = await ok<{ revision: number }>(
    await request.get(grantUrl(owner, siteId, memberId), { headers: auth(owner.token) }),
  );
  return body.revision;
}

async function grant(request: APIRequestContext, owner: Owner, siteId: string, memberId: string, role: string) {
  const expectedRevision = await grantRevision(request, owner, siteId, memberId);
  await ok(
    await request.put(grantUrl(owner, siteId, memberId), {
      headers: auth(owner.token),
      data: { role, expectedRevision },
    }),
  );
}

async function memberSignIn(page: Page, email: string) {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: "云端与 AI" })
    .click();
  await expect(page.getByTestId("server-health-badge")).toContainText("服务端已就绪");
  await page.getByRole("tab", { name: "登录已有租户" }).click();
  await page.getByLabel("邮箱账号").fill(email);
  await page.getByLabel("登录密码（至少 8 位）").fill(PASS);
  const login = page.waitForResponse(
    (r) => r.url().endsWith("/api/v1/auth/login") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "登录服务端" }).click();
  expect((await login).status()).toBe(200);
  await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
  const token = await page.evaluate(
    (k) => (JSON.parse(sessionStorage.getItem(k) ?? "null") as { token?: string } | null)?.token,
    SESSION_KEY,
  );
  expect(token).toBeTruthy();
  await pullWorkspace(page);
  return token as string;
}

async function pullWorkspace(page: Page) {
  const pulled = page.waitForResponse(
    (r) => /\/workspace$/.test(r.url()) && r.request().method() === "GET",
  );
  await page.getByRole("button", { name: "从服务端拉取最新工作区" }).click();
  expect((await pulled).status()).toBe(200);
  await expect(page.getByText(/已拉取服务端工作区版本 r\d+/)).toBeVisible();
}

async function openSiteDirectory(page: Page) {
  await page
    .getByRole("navigation", { name: "主导航" })
    .getByRole("button", { name: /站点生成/ })
    .click();
  const directory = page.getByTestId("site-directory");
  await expect(directory).toBeVisible();
  // Settle on the directory's own idle state, not a fixed sleep.
  const refresh = directory.getByRole("button", { name: /刷新站点目录/ });
  await expect(refresh).toBeEnabled({ timeout: 15_000 });
  // The directory refresh re-reads GET /auth/me (features.tsx onRefresh -> onRefreshCloudAccess).
  const me = page.waitForResponse(
    (r) => r.url().endsWith("/api/v1/auth/me") && r.request().method() === "GET",
  );
  await refresh.click();
  expect((await me).status()).toBe(200);
  await expect(refresh).toBeEnabled({ timeout: 15_000 });
  await expect(directory).not.toHaveAttribute("aria-busy", "true");
  return directory;
}

/** Visit every primary view; return the union of rendered text (and assert no leak per view). */
async function sweepViews(page: Page, forbidden: string[]) {
  const nav = page.getByRole("navigation", { name: "主导航" });
  const names = await nav.getByRole("button").allInnerTexts();
  expect(names.length).toBeGreaterThan(3);
  let seen = "";
  for (const name of names) {
    await nav.getByRole("button", { name: name.trim(), exact: true }).click();
    await page.waitForLoadState("networkidle");
    const text = await page.locator("body").innerText();
    const html = await page.locator("body").innerHTML();
    for (const word of forbidden) {
      expect(text, `view "${name.trim()}" leaks ${word}`).not.toContain(word);
      expect(html, `view "${name.trim()}" markup leaks ${word}`).not.toContain(word);
    }
    seen += `\n${text}`;
  }
  return seen;
}

test("restricted member: viewer A / editor B after grants, zero hidden references, revocation removes B", async ({
  browser,
}) => {
  const id = tag();
  const ownerCtx = await browser.newContext();
  const memberCtx = await browser.newContext();
  try {
    const request = ownerCtx.request;
    const owner = await registerOwner(request, id);
    const memberEmail = `m2s9-member-${id}@fixture.example`;
    const { member } = await ok<{ member: { userId: string } }>(
      await request.post(`${API}/tenants/${owner.tenantId}/memberships`, {
        headers: auth(owner.token),
        data: { email: memberEmail, displayName: "M2S9 Member", password: PASS, role: "viewer" },
      }),
    );
    const siteA = await createSite(request, owner, `S9 Alpha ${id}`);
    const siteB = await createSite(request, owner, `S9 Bravo ${id}`);
    const siteC = await createSite(request, owner, `S9 Charlie ${id}`);
    const hiddenC = [siteC.id, siteC.slug, `S9 Charlie ${id}`];

    // Owner/admin protections: owner cannot be re-bound, nobody can be granted "owner".
    const ownerRev = await grantRevision(request, owner, siteA.id, owner.userId);
    expect(
      (await request.put(grantUrl(owner, siteA.id, owner.userId), {
        headers: auth(owner.token),
        data: { role: "viewer", expectedRevision: ownerRev },
      })).status(),
    ).toBe(422);
    const memberRev = await grantRevision(request, owner, siteA.id, member.userId);
    expect(
      (await request.put(grantUrl(owner, siteA.id, member.userId), {
        headers: auth(owner.token),
        data: { role: "owner", expectedRevision: memberRev },
      })).status(),
    ).toBe(422);

    await grant(request, owner, siteA.id, member.userId, "viewer");
    await grant(request, owner, siteB.id, member.userId, "editor");

    // --- First client UI: the owner sees all three sites (control for the member view).
    const ownerPage = await ownerCtx.newPage();
    await memberSignIn(ownerPage, `m2s9-owner-${id}@fixture.example`);
    const ownerDirectory = await openSiteDirectory(ownerPage);
    for (const name of ["Alpha", "Bravo", "Charlie"]) {
      await expect(ownerDirectory).toContainText(`S9 ${name} ${id}`);
    }

    // --- Second client: the restricted member signs in through the UI.
    const page = await memberCtx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const token = await memberSignIn(page, memberEmail);
    const mreq = memberCtx.request;
    const root = `${API}/tenants/${owner.tenantId}`;

    const me = await ok<Me>(await mreq.get(`${API}/auth/me`, { headers: auth(token) }));
    expect(me.permissions).not.toContain("tenant:manage");
    expect(me.siteRoles.map((s) => s.siteId).sort()).toEqual(["site-default", siteA.id, siteB.id].sort());
    const roleOf = (siteId: string) => me.siteRoles.find((s) => s.siteId === siteId)!.permissions;
    expect(roleOf(siteA.id)).toEqual(["workspace:read"]);
    expect(roleOf(siteB.id)).toEqual(["workspace:read", "site:write", "ai:generate", "ai:accept"]);
    for (const perm of ["site:list_manage", "release:publish", "tenant:manage"]) {
      expect(roleOf(siteB.id)).not.toContain(perm);
    }

    // Read APIs never mention C; C itself is indistinguishable from a missing site.
    for (const path of ["/sites?limit=50", "/sites/manifest", "/workspace", "/suggestions"]) {
      const res = await mreq.get(root + path, { headers: auth(token) });
      expect(res.status(), path).toBe(200);
      const body = await res.text();
      for (const word of hiddenC) expect(body, `${path} leaks ${word}`).not.toContain(word);
    }
    const listed = await ok<{ sites: { id: string }[] }>(
      await mreq.get(`${root}/sites?limit=50`, { headers: auth(token) }),
    );
    expect(listed.sites.map((s) => s.id)).toEqual(expect.arrayContaining([siteA.id, siteB.id]));
    const missing = await mreq.get(`${root}/sites/${siteC.id}`, { headers: auth(token) });
    expect(missing.status()).toBe(404);
    for (const word of hiddenC.slice(2)) expect(await missing.text()).not.toContain(word);

    // Restricted controls: no tenant management, no site creation, no listing source.
    expect((await mreq.get(grantUrl(owner, siteA.id, member.userId), { headers: auth(token) })).status()).toBe(403);
    expect((await mreq.get(`${root}/sites/${siteB.id}/members`, { headers: auth(token) })).status()).toBe(403);
    expect((await mreq.get(`${root}/sites/listing-source`, { headers: auth(token) })).status()).toBe(403);
    expect(
      (await mreq.post(`${root}/sites`, {
        headers: auth(token, { "Idempotency-Key": `m2s9-member-${id}` }),
        data: { name: "Member Attempt" },
      })).status(),
    ).toBe(403);

    // UI: every view renders A and B, and nothing about C.
    await sweepViews(page, hiddenC);
    const directory = await openSiteDirectory(page);
    await expect(directory).toContainText(`S9 Alpha ${id}`);
    await expect(directory).toContainText(`S9 Bravo ${id}`);
    // OQ-5=B: read-only rows keep the 只读 badge; the panel-wide notice only shows when
    // every shown row is read-only (features.tsx panelReadOnly), so not while B is editable.
    const row = (siteId: string) => directory.locator(`li.site-row[data-site-id="${siteId}"]`);
    await expect(row(siteA.id).locator(".site-row-main")).toContainText("只读");
    await expect(row(siteB.id).locator(".site-row-main")).not.toContainText("只读");
    await expect(row(siteC.id)).toHaveCount(0);
    await expect(page.getByTestId("site-directory-read-only")).toHaveCount(0);
    await expect(page.getByTestId("listing-source-denied")).toBeVisible();

    // --- Revocation by the owner client takes effect immediately for the member.
    const revokeRev = await grantRevision(request, owner, siteB.id, member.userId);
    await ok(
      await request.delete(grantUrl(owner, siteB.id, member.userId), {
        headers: auth(owner.token, { "If-Match": `"${revokeRev}"` }),
      }),
    );
    const after = await ok<Me>(await mreq.get(`${API}/auth/me`, { headers: auth(token) }));
    expect(after.siteRoles.map((s) => s.siteId).sort()).toEqual(["site-default", siteA.id].sort());
    expect((await mreq.get(`${root}/sites/${siteB.id}`, { headers: auth(token) })).status()).toBe(404);
    const hiddenAfter = [...hiddenC, siteB.id, siteB.slug, `S9 Bravo ${id}`];
    const filteredReadPaths = ["/sites?limit=50", "/sites/manifest", "/workspace", "/suggestions"];
    for (const path of filteredReadPaths) {
      const res = await mreq.get(root + path, { headers: auth(token) });
      expect(res.status(), path).toBe(200);
      const body = await res.text();
      for (const word of hiddenAfter) expect(body, `${path} leaks ${word} after revoke`).not.toContain(word);
    }
    await page.reload();
    await page
      .getByRole("navigation", { name: "主导航" })
      .getByRole("button", { name: "云端与 AI" })
      .click();
    await expect(page.getByTestId("cloud-revision-badge")).toBeVisible();
    await pullWorkspace(page);
    await sweepViews(page, hiddenAfter);
    const directoryAfter = await openSiteDirectory(page);
    await expect(directoryAfter).toContainText(`S9 Alpha ${id}`);
    await expect(directoryAfter).not.toContainText(`S9 Bravo ${id}`);
    await expect(directoryAfter.locator(`li.site-row[data-site-id="${siteB.id}"]`)).toHaveCount(0);
    // With B revoked every remaining row is read-only, so the panel-wide notice appears.
    await expect(page.getByTestId("site-directory-read-only")).toBeVisible();
    expect(errors).toEqual([]);

    const freshMemberCtx = await browser.newContext();
    try {
      const freshPage = await freshMemberCtx.newPage();
      const freshErrors: string[] = [];
      freshPage.on("pageerror", (e) => freshErrors.push(e.message));
      const headers = auth(await memberSignIn(freshPage, memberEmail));
      const freshRequest = freshMemberCtx.request;

      const freshMe = await ok<Me>(await freshRequest.get(`${API}/auth/me`, { headers }));
      expect(freshMe.siteRoles.map((s) => s.siteId).sort()).toEqual(["site-default", siteA.id].sort());
      expect(freshMe.siteRoles.find((s) => s.siteId === siteA.id)?.permissions).toEqual(["workspace:read"]);
      for (const site of [siteB, siteC]) {
        expect((await freshRequest.get(`${root}/sites/${site.id}`, { headers })).status(), site.id).toBe(404);
      }
      for (const path of filteredReadPaths) {
        const res = await freshRequest.get(root + path, { headers });
        expect(res.status(), path).toBe(200);
        const body = await res.text();
        for (const word of hiddenAfter) expect(body, `${path} leaks ${word} after fresh sign-in`).not.toContain(word);
      }

      await sweepViews(freshPage, hiddenAfter);
      const freshDir = await openSiteDirectory(freshPage);
      const freshAlpha = freshDir.locator(`li.site-row[data-site-id="${siteA.id}"]`);
      await expect(freshAlpha).toContainText(`S9 Alpha ${id}`);
      await expect(freshAlpha.locator(".site-row-main")).toContainText("只读");
      for (const site of [siteB, siteC]) {
        await expect(freshDir.locator(`li.site-row[data-site-id="${site.id}"]`)).toHaveCount(0);
      }
      await expect(freshDir.getByText(`S9 Bravo ${id}`)).toHaveCount(0);
      await expect(freshDir.getByText(`S9 Charlie ${id}`)).toHaveCount(0);
      await expect(freshPage.getByTestId("site-directory-read-only")).toBeVisible();
      expect(freshErrors).toEqual([]);
    } finally {
      await freshMemberCtx.close();
    }
  } finally {
    await memberCtx.close();
    await ownerCtx.close();
  }
});
