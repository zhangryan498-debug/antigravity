import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Icon } from "../Icon";
import { ToastFrame } from "../ToastFrame";

// P0-7 check (2): error toast -> role="alert" + alert icon; success -> role="status" + check icon.
const icon = (name: "alert" | "check") => renderToStaticMarkup(createElement(Icon, { name, size: 16 }));
const render = (isError: boolean) =>
  renderToStaticMarkup(createElement(ToastFrame, { isError, children: "保存结果" }));

describe("ToastFrame role and icon (P0-7)", () => {
  it("renders an error toast as an alert with the alert icon", () => {
    const html = render(true);
    expect(html).toContain('class="toast toast-error"');
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('role="status"');
    expect(html).toContain(icon("alert"));
    expect(html).not.toContain(icon("check"));
  });

  it("renders a success toast as a status with the check icon", () => {
    const html = render(false);
    expect(html).toContain('class="toast"');
    expect(html).toContain('role="status"');
    expect(html).not.toContain('role="alert"');
    expect(html).toContain(icon("check"));
    expect(html).not.toContain(icon("alert"));
  });
});
