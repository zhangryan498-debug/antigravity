// N2 本地商品图片纯领域逻辑（#40 规格 §3/§4/§5/§10）。
// 仅处理格式 magic bytes 判定、大小/张数/alt 校验与 order 归一，不触碰 DOM 或存储。
import type { AllowedImageMime, MediaRef } from "./model";

export const ALLOWED_IMAGE_MIMES: readonly AllowedImageMime[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

/** R-01：单张图片上限 5 MB */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** D-N2-3 提案值：每件商品最多 5 张图（单点常量，便于主理人调整） */
export const MAX_IMAGES_PER_PRODUCT = 5;

/** §5.1：alt 长度上限 */
export const MAX_ALT_LENGTH = 160;

/** 校验头字节所需最小长度（WebP 需要 12 字节） */
export const MAGIC_HEADER_BYTES = 12;

/**
 * R-02 / R-03：仅凭文件头 magic bytes 判定 JPG / PNG / WebP，不轻信扩展名或 File.type，
 * 天然排除 SVG（XSS 载体）、GIF、HEIC 等非白名单格式。
 */
export function detectImageMime(bytes: Uint8Array): AllowedImageMime | null {
  if (bytes.length < 3) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: "RIFF" (0..3) + size (4..7) + "WEBP" (8..11)
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

/** 根据 MIME 返回静态导出使用的安全扩展名。 */
export function mimeToExtension(mime?: AllowedImageMime): "jpg" | "png" | "webp" {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

/** 格式化字节数为 MB（1 位小数，如 6.2）。 */
export function formatBytesMB(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

/** 从文件名、MIME 或头字节推断用户可读的格式名称（用于错误提示）。 */
export function detectFileFormatHint(
  file: { name?: string; type?: string },
  headerBytes?: Uint8Array,
): string | null {
  if (headerBytes && headerBytes.length >= 4) {
    const ascii = String.fromCharCode(
      ...headerBytes.slice(0, Math.min(headerBytes.length, 16)),
    ).trimStart();
    if (ascii.startsWith("<svg") || ascii.startsWith("<?xml")) return "SVG";
    if (ascii.startsWith("GIF8")) return "GIF";
    if (headerBytes.length >= 12) {
      const box = String.fromCharCode(...headerBytes.slice(4, 12));
      if (
        box.includes("ftypheic") ||
        box.includes("ftypheix") ||
        box.includes("ftypmif1")
      ) {
        return "HEIC";
      }
    }
  }
  const type = (file.type ?? "").toLowerCase();
  if (type.includes("svg")) return "SVG";
  if (type.includes("gif")) return "GIF";
  if (type.includes("heic") || type.includes("heif")) return "HEIC";
  const extMatch = (file.name ?? "").match(/\.([a-zA-Z0-9]+)$/);
  if (extMatch) {
    return extMatch[1].toUpperCase();
  }
  return null;
}

export type ImageFileValidationResult =
  | { ok: true; mime: AllowedImageMime }
  | {
      ok: false;
      code: "empty" | "too_large" | "unsupported_format";
      message: string;
    };

/**
 * 校验单个图片文件：大小（≤5 MB）与 magic bytes（JPG/PNG/WebP）。
 * 错误文案严格对位规格 §4.5。
 */
export function validateImageFile(
  file: { name: string; size: number; type?: string },
  headerBytes: Uint8Array,
): ImageFileValidationResult {
  if (file.size <= 0 || headerBytes.length === 0) {
    return {
      ok: false,
      code: "empty",
      message: "这个文件读不出来，可能已损坏。换一个文件试试。",
    };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      code: "too_large",
      message: `这张 ${formatBytesMB(file.size)} MB，超过 5 MB 上限。请压缩后再选。`,
    };
  }
  const mime = detectImageMime(headerBytes);
  if (!mime) {
    const hint = detectFileFormatHint(file, headerBytes);
    const detail = hint
      ? `这个文件是 ${hint}，请另存为 JPG 后再选。`
      : "请另存为 JPG 后再选。";
    return {
      ok: false,
      code: "unsupported_format",
      message: `只支持 JPG、PNG、WebP。${detail}`,
    };
  }
  return { ok: true, mime };
}

/** R-06 / AC-N2-3：校验单张图片的 alt 描述。 */
export function validateAltText(alt: string): string | null {
  const trimmed = alt.trim();
  if (!trimmed) {
    return "请填写图片描述（alt），读屏用户靠它理解这张图";
  }
  if (trimmed.length > MAX_ALT_LENGTH) {
    return `图片描述（alt）最多 ${MAX_ALT_LENGTH} 个字符`;
  }
  return null;
}

/** 提交前校验商品全部图片的 alt，返回第一处缺失位置供就地报错与聚焦。 */
export function validateMediaAltList(
  media: ReadonlyArray<{ id: string; alt: string }>,
): { ok: true } | { ok: false; index: number; id: string; message: string } {
  for (let i = 0; i < media.length; i += 1) {
    const err = validateAltText(media[i].alt);
    if (err) {
      return { ok: false, index: i, id: media[i].id, message: err };
    }
  }
  return { ok: true };
}

/** 按 order 排序并重新归一为 0, 1, 2...，保证封面 order === 0。 */
export function normalizeMediaOrder<T extends { order: number }>(
  media: readonly T[],
): T[] {
  return [...media]
    .sort((a, b) => a.order - b.order)
    .map((item, index) => ({ ...item, order: index }));
}

/** §4.3：将指定 id 设为首图（order = 0），其余保持原相对顺序顺延。 */
export function setPrimaryMedia<T extends { id: string; order: number }>(
  media: readonly T[],
  id: string,
): T[] {
  const sorted = normalizeMediaOrder(media);
  const target = sorted.find((item) => item.id === id);
  if (!target) return sorted;
  const rest = sorted.filter((item) => item.id !== id);
  return [target, ...rest].map((item, index) => ({ ...item, order: index }));
}

/** §4.3 / AC-N2-8：删除指定图片并重排 order；删除首图后原第二张自动成为封面。 */
export function removeMediaItem<T extends { id: string; order: number }>(
  media: readonly T[],
  id: string,
): T[] {
  const remaining = normalizeMediaOrder(media).filter((item) => item.id !== id);
  return remaining.map((item, index) => ({ ...item, order: index }));
}

/** 获取封面图（order 最小者）；无图返回 null。 */
export function getCoverMedia(media?: readonly MediaRef[]): MediaRef | null {
  if (!media || media.length === 0) return null;
  let cover = media[0];
  for (let i = 1; i < media.length; i += 1) {
    if (media[i].order < cover.order) cover = media[i];
  }
  return cover;
}

/** §4.5 / D-N2-3：限制单商品最多图片张数，超限时截断并给出明确文案。 */
export function applyProductImageLimit<T>(
  existingCount: number,
  incoming: readonly T[],
  limit = MAX_IMAGES_PER_PRODUCT,
): { accepted: T[]; skippedCount: number; warning: string | null } {
  const remaining = Math.max(0, limit - existingCount);
  if (incoming.length <= remaining) {
    return { accepted: [...incoming], skippedCount: 0, warning: null };
  }
  const accepted = incoming.slice(0, remaining);
  const skippedCount = incoming.length - accepted.length;
  const warning =
    remaining === 0
      ? `每件商品最多 ${limit} 张图，请先删除旧图后再添加。`
      : `每件商品最多 ${limit} 张图，这次只加了前 ${accepted.length} 张。`;
  return { accepted, skippedCount, warning };
}
