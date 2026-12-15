import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Icon } from "../Icon";

// Vitest stubs CSS imports. Read the actual stylesheet and JSX without requiring Node types in the app.
const fsModule = "node:fs";
const { readFileSync } = await import(/* @vite-ignore */ fsModule) as {
  readFileSync(path: URL, encoding: "utf8"): string;
};
const readSource = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

describe("Sweep 11 UI polish & a11y tokens (Slice 2)", () => {
  it("shared Icon renders aria-hidden=true with requested size", () => {
    const html = renderToStaticMarkup(createElement(Icon, { name: "help", size: 14 }));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('width="14"');
    expect(html).toContain('height="14"');
  });

  it("site-ai-denied retains Chinese hint, role=status, and help Icon size 14", () => {
    const match = readSource("cloudFeatures.tsx").match(/<p[^>]*data-testid="site-ai-denied"[^>]*>[^<]*<Icon[^>]*>[^<]*<\/p>/);
    expect(match).not.toBeNull();
    const block = match![0];
    expect(block).toContain('role="status"');
    expect(block).toContain('name="help"');
    expect(block).toContain("size={14}");
    expect(block).toContain("当前角色在该站点无生成站点 AI 内容的权限，请联系租户管理员。");
  });

  it("non-CLI generation actions use cloud-generation-actions with grid-column: 1 / -1 in styles.css instead of inline", () => {
    const nonCliBlock = readSource("cloudFeatures.tsx").match(/models\.snapshot\.mode !== "cli" && <div[^>]*>/);
    expect(nonCliBlock).not.toBeNull();
    expect(nonCliBlock![0]).toContain("cloud-generation-actions");
    expect(nonCliBlock![0]).not.toContain("gridColumn");

    expect(readSource("styles.css")).toMatch(/\.cloud-generation-actions\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  });

  it.each([
    ["CliQuotaDashboard", "alert", "alert", "bridgeCopy.quotaDenied", 1],
    ["GenerationModelField", "alert", "alert", 'D4["D4-07A"]', 1],
    ["CustomEndpointSettings", "status", "check", "copy.revoke.receipt", 1],
    ["DefaultModelSettings", "status", "check", "copy.saved", 1],
    ["features", "alert", "alert", "bridgeCopy.denied", 3],
  ] as const)("%s preserves %s text and its decorative icon", (file, role, icon, copy, count) => {
    const row = `<p role="${role}"><Icon name="${icon}" size={14} />{${copy}}</p>`;
    expect(readSource(`${file}.tsx`).split(row)).toHaveLength(count + 1);
  });
});
