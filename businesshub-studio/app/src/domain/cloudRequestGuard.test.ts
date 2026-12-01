import { describe, expect, it } from "vitest";
import { CloudRequestGuard } from "./cloudRequestGuard";

const s = (token: string, tenant: string) => ({
  token,
  tenant: { id: tenant },
});

describe("U-13 CloudRequestGuard", () => {
  it("logout invalidates a request started before it", () => {
    const g = new CloudRequestGuard(s("t1", "a"));
    const ticket = g.begin();
    g.noteSession(null);
    expect(g.isCurrent(ticket)).toBe(false);
  });

  it("a token change or a tenant change invalidates", () => {
    const g = new CloudRequestGuard(s("t1", "a"));
    const before = g.begin();
    g.noteSession(s("t2", "a"));
    expect(g.isCurrent(before)).toBe(false);
    const afterToken = g.begin();
    g.noteSession(s("t2", "b"));
    expect(g.isCurrent(afterToken)).toBe(false);
  });

  it("the same session again (e.g. a new revision) keeps requests current", () => {
    const g = new CloudRequestGuard(s("t1", "a"));
    const ticket = g.begin();
    g.noteSession(s("t1", "a"));
    expect(g.isCurrent(ticket)).toBe(true);
  });

  it("switching away and back does not revive an old request", () => {
    const g = new CloudRequestGuard(s("t1", "a"));
    const ticket = g.begin();
    g.noteSession(s("t2", "b"));
    g.noteSession(s("t1", "a"));
    expect(g.isCurrent(ticket)).toBe(false);
  });

  it("invalidate() drops everything in flight", () => {
    const g = new CloudRequestGuard(s("t1", "a"));
    const ticket = g.begin();
    g.invalidate();
    expect(g.isCurrent(ticket)).toBe(false);
    expect(g.isCurrent(g.begin())).toBe(true);
  });
});
