import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ProductThumbCell } from "../ProductThumbCell";
import type { MediaRef } from "./model";

// P2-8 / VS-IMG-01: missing or evicted product blobs never yield a broken <img>.
const cover = {
  id: "media-1",
  alt: "米色帆布托特包正面",
  order: 0,
} as unknown as MediaRef;

const noop = () => {};

function render(props: { coverUrl?: string; isMissing: boolean; withCover?: boolean }) {
  return renderToStaticMarkup(
    <ProductThumbCell
      name="托特包"
      category="包袋"
      palette="sand"
      cover={props.withCover === false ? null : cover}
      coverUrl={props.coverUrl}
      isMissing={props.isMissing}
      onAddImage={noop}
      onReupload={noop}
    />,
  );
}

describe("ProductThumbCell missing-blob fallback (P2-8)", () => {
  it("renders .thumb-missing-badge and the palette monogram, no <img>, when the cover blob is missing", () => {
    const html = render({ coverUrl: undefined, isMissing: true });
    expect(html).toContain('class="thumb-missing-badge"');
    expect(html).toContain('role="status"');
    expect(html).toContain('class="product-thumb palette-sand"');
    expect(html).not.toContain("<img");
  });

  it("never renders an <img> for an evicted blob even if a stale URL is still passed", () => {
    const html = render({ coverUrl: "blob:stale", isMissing: true });
    expect(html).toContain('class="thumb-missing-badge"');
    expect(html).not.toContain("<img");
    expect(html).not.toContain("blob:stale");
  });

  it("renders a 42x42 <img> with an explicit alt when the blob is available", () => {
    const html = render({ coverUrl: "blob:ok", isMissing: false });
    expect(html).toContain('class="product-thumb product-thumb-img"');
    expect(html).toContain('alt="米色帆布托特包正面"');
    expect(html).toContain('width="42"');
    expect(html).toContain('height="42"');
    expect(html).not.toContain("thumb-missing-badge");
  });

  it("shows the monogram without a missing badge when the product has no cover", () => {
    const html = render({ withCover: false, isMissing: false });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("thumb-missing-badge");
    expect(html).toContain("补图");
  });
});
