import { describe, expect, it } from "vitest";
import { CloudApiError, type CloudSession } from "./cloudClient";
import {
  APPROVAL_MESSAGES,
  approvalErrorMessage,
  approveProductInCloud,
  syncComparableJson,
} from "./cloudApproval";
import { createSeed } from "./seed";
import { approveProduct } from "./store";
import { WORKSPACE_REJECTED_PREFIX } from "./serverWorkspace";

const err = (
  statusCode: number,
  code: string,
  details?: Record<string, unknown>,
) =>
  new CloudApiError({
    statusCode,
    code,
    message: `server says ${code}`,
    details,
  });

const CASES: Array<[string, CloudApiError, string]> = [
  ["401", err(401, "UNAUTHENTICATED"), APPROVAL_MESSAGES.UNAUTHENTICATED],
  [
    "403 TENANT_ACCESS_DENIED",
    err(403, "TENANT_ACCESS_DENIED"),
    APPROVAL_MESSAGES.TENANT_ACCESS_DENIED,
  ],
  [
    "403 PERMISSION_DENIED (no details)",
    err(403, "PERMISSION_DENIED"),
    APPROVAL_MESSAGES.PERMISSION_DENIED,
  ],
  [
    "404 PRODUCT_NOT_FOUND",
    err(404, "PRODUCT_NOT_FOUND"),
    APPROVAL_MESSAGES.PRODUCT_NOT_FOUND,
  ],
  [
    "409 VERSION_CONFLICT",
    err(409, "VERSION_CONFLICT"),
    APPROVAL_MESSAGES.VERSION_CONFLICT,
  ],
  [
    "422 VALIDATION_FAILED",
    err(422, "VALIDATION_FAILED"),
    APPROVAL_MESSAGES.VALIDATION_FAILED,
  ],
  [
    "422 PRODUCT_NOT_APPROVABLE",
    err(422, "PRODUCT_NOT_APPROVABLE"),
    APPROVAL_MESSAGES.PRODUCT_NOT_APPROVABLE,
  ],
  [
    "403 RELEASE_HISTORY_IMMUTABLE",
    err(403, "RELEASE_HISTORY_IMMUTABLE"),
    APPROVAL_MESSAGES.RELEASE_HISTORY_IMMUTABLE,
  ],
];

describe("U-01 approval error messages", () => {
  for (const [name, e, expected] of CASES) {
    it(`${name} maps to its own message`, () => {
      expect(approvalErrorMessage(e)).toBe(expected);
    });
  }

  it("every code has a distinct message", () => {
    const messages = CASES.map(([, e]) => approvalErrorMessage(e));
    expect(new Set(messages).size).toBe(CASES.length);
  });

  it("PERMISSION_DENIED names deniedAreas when present", () => {
    const msg = approvalErrorMessage(
      err(403, "PERMISSION_DENIED", {
        deniedAreas: ["catalog:approve", "release:publish", "future:area"],
      }),
    );
    expect(msg).toContain("商品审核");
    expect(msg).toContain("发布版本");
    expect(msg).toContain("future:area");
    expect(msg).not.toBe(APPROVAL_MESSAGES.PERMISSION_DENIED);
  });

  it("PERMISSION_DENIED with empty or malformed deniedAreas is generic", () => {
    expect(
      approvalErrorMessage(err(403, "PERMISSION_DENIED", { deniedAreas: [] })),
    ).toBe(APPROVAL_MESSAGES.PERMISSION_DENIED);
    expect(
      approvalErrorMessage(
        err(403, "PERMISSION_DENIED", { deniedAreas: "catalog" }),
      ),
    ).toBe(APPROVAL_MESSAGES.PERMISSION_DENIED);
  });
});

const session: CloudSession = {
  token: "test-token",
  user: { id: "u1", email: "fixture@example.test", displayName: "F" },
  tenant: {
    id: "tenant-a",
    slug: "a",
    name: "A",
    dailyBudgetUsdMicros: 0,
    aiCircuitOpen: false,
  },
  role: "reviewer",
  permissions: ["workspace:read", "catalog:approve"],
  revision: 4,
};

type Call = { url: string; init: RequestInit };
function stubFetch(status: number, body: unknown, calls: Call[]) {
  return (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }) as unknown as typeof fetch;
}

describe("U-01 approveProductInCloud", () => {
  it("POSTs strictly {expectedRevision} and returns the validated state + revision", async () => {
    const local = createSeed();
    const serverState = approveProduct(local, "p-ceramic");
    const calls: Call[] = [];
    const res = await approveProductInCloud(session, local, "p-ceramic", {
      serverSnapshot: syncComparableJson(local),
      fetchImpl: stubFetch(
        200,
        {
          tenantId: "tenant-a",
          revision: 5,
          updatedAt: "2026-12-02T00:00:00Z",
          state: serverState,
        },
        calls,
      ),
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "/api/v1/tenants/tenant-a/catalog/products/p-ceramic/approve",
    );
    expect(calls[0].init.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      expectedRevision: 4,
    });
    expect(res.kind).toBe("applied");
    if (res.kind === "applied") {
      expect(res.revision).toBe(5);
      expect(
        res.state.products.find((p) => p.id === "p-ceramic")?.status,
      ).toBe("ready");
    }
  });

  it("rejects a schema-invalid response and applies nothing", async () => {
    const local = createSeed();
    const calls: Call[] = [];
    const res = await approveProductInCloud(session, local, "p-ceramic", {
      serverSnapshot: syncComparableJson(local),
      fetchImpl: stubFetch(
        200,
        { tenantId: "tenant-a", revision: 5, state: { products: 1 } },
        calls,
      ),
    });
    expect(calls.length).toBe(1);
    expect(res.kind).toBe("error");
    if (res.kind === "error") expect(res.message).toContain(WORKSPACE_REJECTED_PREFIX);
  });

  it.each([
    ["missing", {}],
    ["another tenant", { tenantId: "tenant-b" }],
    ["tenant.id differs", { tenantId: "tenant-a", tenant: { id: "tenant-b" } }],
  ])(
    "rejects an approve response with tenantId %s and leaves local state untouched",
    async (_name, tenantFields) => {
      const local = createSeed();
      const localBefore = JSON.stringify(local);
      const calls: Call[] = [];
      const res = await approveProductInCloud(session, local, "p-ceramic", {
        serverSnapshot: syncComparableJson(local),
        fetchImpl: stubFetch(
          200,
          {
            ...tenantFields,
            revision: 5,
            updatedAt: "2026-12-02T00:00:00Z",
            state: approveProduct(local, "p-ceramic"),
          },
          calls,
        ),
      });
      expect(calls.length).toBe(1);
      expect(res.kind).toBe("error");
      if (res.kind === "error") {
        expect(res.message).toContain(WORKSPACE_REJECTED_PREFIX);
        expect(res.message).toContain("租户");
      }
      expect("state" in res).toBe(false);
      expect(res.serverState).toBeUndefined();
      expect(JSON.stringify(local)).toBe(localBefore);
    },
  );

  it("already-ready product is a no-op without a request", async () => {
    const local = approveProduct(createSeed(), "p-ceramic");
    const calls: Call[] = [];
    const res = await approveProductInCloud(session, local, "p-ceramic", {
      fetchImpl: stubFetch(500, {}, calls),
    });
    expect(res).toEqual({ kind: "noop" });
    expect(calls).toHaveLength(0);
  });

  it("server error carries details.deniedAreas into the message", async () => {
    const local = createSeed();
    const calls: Call[] = [];
    const res = await approveProductInCloud(session, local, "p-ceramic", {
      serverSnapshot: syncComparableJson(local),
      fetchImpl: stubFetch(
        403,
        {
          error: {
            code: "PERMISSION_DENIED",
            message: "denied",
            details: { deniedAreas: ["catalog:approve"] },
          },
        },
        calls,
      ),
    });
    expect(calls.length).toBe(1);
    expect(res).toEqual({
      kind: "error",
      message: expect.stringContaining("商品审核"),
    });
  });

  it("flat error.deniedAreas (HttpError shape) is also named", async () => {
    const local = createSeed();
    const calls: Call[] = [];
    const res = await approveProductInCloud(session, local, "p-ceramic", {
      serverSnapshot: syncComparableJson(local),
      fetchImpl: stubFetch(
        403,
        {
          error: {
            code: "PERMISSION_DENIED",
            message: "denied",
            deniedAreas: ["catalog:approve"],
          },
        },
        calls,
      ),
    });
    expect(calls.length).toBe(1);
    expect(res).toEqual({
      kind: "error",
      message: expect.stringContaining("商品审核"),
    });
  });
});
