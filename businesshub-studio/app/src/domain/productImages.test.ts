import { describe, expect, it } from "vitest";
import {
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_PRODUCT,
  applyProductImageLimit,
  detectImageMime,
  getCoverMedia,
  mimeToExtension,
  normalizeMediaOrder,
  removeMediaItem,
  setPrimaryMedia,
  validateAltText,
  validateImageFile,
  validateMediaAltList,
} from "./productImages";

const JPG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_HEADER = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const WEBP_HEADER = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const SVG_HEADER = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
const GIF_HEADER = new TextEncoder().encode("GIF89a......");

describe("N2 productImages magic bytes & file validation (R-01, R-02, R-03, AC-N2-1, AC-N2-7)", () => {
  it("recognizes JPG, PNG, WebP strictly by magic bytes", () => {
    expect(detectImageMime(JPG_HEADER)).toBe("image/jpeg");
    expect(detectImageMime(PNG_HEADER)).toBe("image/png");
    expect(detectImageMime(WEBP_HEADER)).toBe("image/webp");
    expect(mimeToExtension("image/jpeg")).toBe("jpg");
    expect(mimeToExtension("image/png")).toBe("png");
    expect(mimeToExtension("image/webp")).toBe("webp");
  });

  it("rejects SVG (even when renamed to .jpg) and GIF", () => {
    expect(detectImageMime(SVG_HEADER)).toBeNull();
    expect(detectImageMime(GIF_HEADER)).toBeNull();

    const disguisedSvg = validateImageFile(
      { name: "evil.jpg", size: SVG_HEADER.length, type: "image/jpeg" },
      SVG_HEADER,
    );
    expect(disguisedSvg.ok).toBe(false);
    if (!disguisedSvg.ok) {
      expect(disguisedSvg.code).toBe("unsupported_format");
      expect(disguisedSvg.message).toContain("只支持 JPG、PNG、WebP");
      expect(disguisedSvg.message).toContain("SVG");
    }
  });

  it("rejects files over 5 MB with actual size in MB (AC-N2-1)", () => {
    const oversized = validateImageFile(
      { name: "huge.jpg", size: 6.2 * 1024 * 1024, type: "image/jpeg" },
      JPG_HEADER,
    );
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) {
      expect(oversized.code).toBe("too_large");
      expect(oversized.message).toContain("6.2 MB");
      expect(oversized.message).toContain("超过 5 MB");
    }

    const exactLimit = validateImageFile(
      { name: "ok.png", size: MAX_IMAGE_BYTES, type: "image/png" },
      PNG_HEADER,
    );
    expect(exactLimit).toEqual({ ok: true, mime: "image/png" });
  });

  it("rejects empty or corrupted zero-byte files", () => {
    const empty = validateImageFile(
      { name: "empty.jpg", size: 0, type: "image/jpeg" },
      new Uint8Array([]),
    );
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.code).toBe("empty");
  });
});

describe("N2 alt validation, ordering & per-product limit (R-06, AC-N2-3, AC-N2-8, D-N2-3)", () => {
  it("requires non-empty alt and locates first missing alt", () => {
    expect(validateAltText("   ")).toContain("请填写图片描述（alt）");
    expect(validateAltText("米色帆布托特包正面")).toBeNull();
    expect(validateAltText("a".repeat(161))).toContain("160");

    const check = validateMediaAltList([
      { id: "m1", alt: "正面" },
      { id: "m2", alt: "  " },
    ]);
    expect(check.ok).toBe(false);
    if (!check.ok) {
      expect(check.index).toBe(1);
      expect(check.id).toBe("m2");
    }
  });

  it("normalizes order, promotes primary, and promotes second image when cover is deleted (AC-N2-8)", () => {
    const list = [
      { id: "m1", alt: "图1", order: 2 },
      { id: "m2", alt: "图2", order: 5 },
      { id: "m3", alt: "图3", order: 1 },
    ];
    const normalized = normalizeMediaOrder(list);
    expect(normalized.map((x) => `${x.id}:${x.order}`)).toEqual([
      "m3:0",
      "m1:1",
      "m2:2",
    ]);

    const promoted = setPrimaryMedia(normalized, "m2");
    expect(promoted.map((x) => `${x.id}:${x.order}`)).toEqual([
      "m2:0",
      "m3:1",
      "m1:2",
    ]);

    const afterDeleteCover = removeMediaItem(promoted, "m2");
    expect(afterDeleteCover.map((x) => `${x.id}:${x.order}`)).toEqual([
      "m3:0",
      "m1:1",
    ]);
    expect(getCoverMedia(afterDeleteCover)?.id).toBe("m3");
  });

  it("enforces MAX_IMAGES_PER_PRODUCT (5) with explicit truncation warning", () => {
    expect(MAX_IMAGES_PER_PRODUCT).toBe(5);
    const res = applyProductImageLimit(3, ["a", "b", "c", "d"]);
    expect(res.accepted).toEqual(["a", "b"]);
    expect(res.skippedCount).toBe(2);
    expect(res.warning).toContain("最多 5 张图");
    expect(res.warning).toContain("前 2 张");
  });
});
