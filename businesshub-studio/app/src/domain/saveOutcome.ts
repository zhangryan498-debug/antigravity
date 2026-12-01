import { isQuotaExceededError } from "./imageStorage";

/** U-11: the result of one local save attempt; callers must not report success on `ok: false`. */
export type SaveOutcome = { ok: true } | { ok: false; error: string };

export const SAVE_QUOTA_ERROR =
  "保存失败：浏览器本地空间已满，修改未写入本地（仅保留在当前页面）。请导出备份或清理空间后重试";
export const SAVE_UNAVAILABLE_ERROR =
  "保存失败：浏览器存储不可用，修改未写入本地（仅保留在当前页面）。请导出备份后重试";

/** Runs a synchronous save and converts any throw into a reportable outcome. */
export function attemptSave(save: () => void): SaveOutcome {
  try {
    save();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: isQuotaExceededError(err)
        ? SAVE_QUOTA_ERROR
        : SAVE_UNAVAILABLE_ERROR,
    };
  }
}
