// N2 本地图片存储层（#40 规格 §5.2–§5.6，R-04 / R-12 / R-17）。
// 默认使用浏览器原生 IndexedDB（库名 businesshub-media:v1，零第三方依赖），
// 并按可替换适配接口设计，方便未来替换云端存储实现而不改动 product.media 引用结构。
import type { AllowedImageMime } from "./model";
import { formatBytesMB } from "./productImages";

export const IMAGE_DB_NAME = "businesshub-media:v1";
export const IMAGE_DB_VERSION = 1;
export const IMAGE_STORE_NAME = "blobs";

/** §5.6 / D2d：孤儿 blob 保留 90 天后再清理，防误删未保存或待恢复的图片。 */
export const ORPHAN_GRACE_MS = 90 * 24 * 60 * 60 * 1000;

/** U-12 / D5: label shown next to local image usage (Art Director, final). */
export const IMAGES_STAY_LOCAL_LABEL = "Images stay on this device";

/** U-12 / D5: supporting sentence shown with the label (Art Director, final). */
export const IMAGES_STAY_LOCAL_SENTENCE =
  "Images are not included in JSON backups. Keep your original image files so you can add them again after restoring a backup on another device.";

export type StartupBootKind = "ok" | "empty" | "corrupt" | "legacy";

/**
 * U-12: orphan cleanup must never run while local data is corrupt/legacy or a
 * recovery is pending — the referenced-ID set would come from a fallback
 * state, so recoverable images would look like orphans.
 */
export function shouldRunStartupOrphanCleanup(opts: {
  bootKind: StartupBootKind;
  recoveryPending: boolean;
}): boolean {
  if (opts.recoveryPending) return false;
  return opts.bootKind === "ok" || opts.bootKind === "empty";
}

/** Runs the one-off start-up orphan cleanup only when it is safe to do so. */
export async function runStartupOrphanCleanup(
  storage: Pick<ImageStorageAdapter, "cleanupOrphans">,
  opts: {
    bootKind: StartupBootKind;
    recoveryPending: boolean;
    referencedIds: ReadonlySet<string>;
    now?: number;
  },
): Promise<string[]> {
  if (!shouldRunStartupOrphanCleanup(opts)) return [];
  return storage.cleanupOrphans(opts.referencedIds, opts.now);
}

export interface StoredImageRecord {
  id: string;
  blob: Blob;
  mime: AllowedImageMime;
  bytes: number;
  width: number;
  height: number;
  createdAt: number;
}

export interface StoredImageMeta {
  id: string;
  bytes: number;
  createdAt: number;
}

export interface StorageEstimate {
  usage: number;
  quota: number;
  remaining: number;
}

export interface ImageStorageAdapter {
  put(record: StoredImageRecord): Promise<void>;
  get(id: string): Promise<StoredImageRecord | null>;
  getMany(ids: readonly string[]): Promise<Map<string, StoredImageRecord>>;
  delete(id: string): Promise<void>;
  listMeta(): Promise<StoredImageMeta[]>;
  getTotalBytes(): Promise<number>;
  estimateStorage(): Promise<StorageEstimate | null>;
  cleanupOrphans(
    referencedIds: ReadonlySet<string>,
    now?: number,
    graceMs?: number,
  ): Promise<string[]>;
}

/** 检测底层异常是否为浏览器存储配额耗尽（QuotaExceededError）。 */
export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const candidate = err as { name?: string; code?: number; message?: string };
  if (
    candidate.name === "QuotaExceededError" ||
    candidate.name === "NS_ERROR_DOM_QUOTA_REACHED"
  ) {
    return true;
  }
  if (candidate.code === 22 || candidate.code === 1014) {
    return true;
  }
  if (
    typeof candidate.message === "string" &&
    /quota/i.test(candidate.message)
  ) {
    return true;
  }
  return false;
}

/** R-12 / AC-N2-4：配额写满时的结构化错误，供 UI 渲染页面级 alert 与重试按钮。 */
export class ImageQuotaError extends Error {
  readonly requiredBytes: number;
  readonly availableBytes: number | null;
  readonly shortfallBytes: number;

  constructor(requiredBytes: number, availableBytes: number | null = null) {
    const shortfall =
      availableBytes !== null
        ? Math.max(requiredBytes - availableBytes, 0)
        : requiredBytes;
    const shortfallLabel = formatBytesMB(Math.max(shortfall, 1024 * 100));
    super(
      `浏览器本地空间不足，还差约 ${shortfallLabel} MB。可以删掉一些旧图后重试，或先导出备份。`,
    );
    this.name = "ImageQuotaError";
    this.requiredBytes = requiredBytes;
    this.availableBytes = availableBytes;
    this.shortfallBytes = shortfall;
  }
}

function getIndexedDB(): IDBFactory {
  const idb = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  if (!idb) {
    throw new Error("当前环境不支持本地图片存储（IndexedDB 不可用）");
  }
  return idb;
}

function openImageDb(
  dbName = IMAGE_DB_NAME,
  version = IMAGE_DB_VERSION,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = getIndexedDB().open(dbName, version);
    } catch (err) {
      reject(err);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IMAGE_STORE_NAME)) {
        const store = db.createObjectStore(IMAGE_STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("无法打开本地图片数据库"));
  });
}

function runRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("本地图片存储请求失败"));
  });
}

function waitTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("本地图片存储事务失败"));
    tx.onabort = () => reject(tx.error ?? new Error("本地图片存储事务已中止"));
  });
}

/** 创建基于原生 IndexedDB 的本地图片存储适配器（库名 businesshub-media:v1）。 */
export function createIndexedDbImageStorage(
  dbName = IMAGE_DB_NAME,
): ImageStorageAdapter {
  const estimateStorage = async (): Promise<StorageEstimate | null> => {
    try {
      const storage = (
        globalThis as {
          navigator?: {
            storage?: {
              estimate?: () => Promise<{ usage?: number; quota?: number }>;
            };
          };
        }
      ).navigator?.storage;
      if (!storage || typeof storage.estimate !== "function") return null;
      const result = await storage.estimate();
      if (
        typeof result?.quota === "number" &&
        typeof result?.usage === "number"
      ) {
        return {
          usage: result.usage,
          quota: result.quota,
          remaining: Math.max(0, result.quota - result.usage),
        };
      }
      return null;
    } catch {
      return null;
    }
  };

  const put = async (record: StoredImageRecord): Promise<void> => {
    const estimate = await estimateStorage();
    if (estimate && record.bytes > 0 && estimate.remaining < record.bytes) {
      throw new ImageQuotaError(record.bytes, estimate.remaining);
    }

    const db = await openImageDb(dbName);
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, "readwrite");
      const store = tx.objectStore(IMAGE_STORE_NAME);
      const txDone = waitTransaction(tx);
      try {
        // 使用 add 对位 AC-N2-4（mock IDBObjectStore.add 抛 QuotaExceededError）
        await runRequest(store.add(record));
        await txDone;
      } catch (err) {
        txDone.catch(() => {});
        if (isQuotaExceededError(err)) {
          throw new ImageQuotaError(record.bytes, estimate?.remaining ?? null);
        }
        throw err;
      }
    } finally {
      db.close();
    }
  };

  const get = async (id: string): Promise<StoredImageRecord | null> => {
    let db: IDBDatabase;
    try {
      db = await openImageDb(dbName);
    } catch {
      return null;
    }
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, "readonly");
      const store = tx.objectStore(IMAGE_STORE_NAME);
      const result = await runRequest<StoredImageRecord | undefined>(
        store.get(id),
      );
      return result ?? null;
    } finally {
      db.close();
    }
  };

  const getMany = async (
    ids: readonly string[],
  ): Promise<Map<string, StoredImageRecord>> => {
    const unique = [...new Set(ids)].filter(Boolean);
    const map = new Map<string, StoredImageRecord>();
    if (!unique.length) return map;
    let db: IDBDatabase;
    try {
      db = await openImageDb(dbName);
    } catch {
      return map;
    }
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, "readonly");
      const store = tx.objectStore(IMAGE_STORE_NAME);
      const results = await Promise.all(
        unique.map(async (id) => {
          try {
            const rec = await runRequest<StoredImageRecord | undefined>(
              store.get(id),
            );
            return [id, rec] as const;
          } catch {
            return [id, undefined] as const;
          }
        }),
      );
      for (const [id, rec] of results) {
        if (rec) map.set(id, rec);
      }
      return map;
    } finally {
      db.close();
    }
  };

  const del = async (id: string): Promise<void> => {
    const db = await openImageDb(dbName);
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, "readwrite");
      const store = tx.objectStore(IMAGE_STORE_NAME);
      const txDone = waitTransaction(tx);
      await runRequest(store.delete(id));
      await txDone;
    } finally {
      db.close();
    }
  };

  const listMeta = async (): Promise<StoredImageMeta[]> => {
    let db: IDBDatabase;
    try {
      db = await openImageDb(dbName);
    } catch {
      return [];
    }
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, "readonly");
      const store = tx.objectStore(IMAGE_STORE_NAME);
      const all = await runRequest<StoredImageRecord[]>(store.getAll());
      return (all ?? []).map((rec) => ({
        id: rec.id,
        bytes: rec.bytes ?? rec.blob?.size ?? 0,
        createdAt: rec.createdAt ?? 0,
      }));
    } finally {
      db.close();
    }
  };

  const getTotalBytes = async (): Promise<number> => {
    const meta = await listMeta();
    return meta.reduce((sum, item) => sum + item.bytes, 0);
  };

  const cleanupOrphans = async (
    referencedIds: ReadonlySet<string>,
    now = Date.now(),
    graceMs = ORPHAN_GRACE_MS,
  ): Promise<string[]> => {
    const meta = await listMeta();
    const expired = meta.filter(
      (item) =>
        !referencedIds.has(item.id) && now - item.createdAt >= graceMs,
    );
    if (!expired.length) return [];
    const db = await openImageDb(dbName);
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, "readwrite");
      const store = tx.objectStore(IMAGE_STORE_NAME);
      const txDone = waitTransaction(tx);
      for (const item of expired) {
        await runRequest(store.delete(item.id));
      }
      await txDone;
      return expired.map((item) => item.id);
    } finally {
      db.close();
    }
  };

  return {
    put,
    get,
    getMany,
    delete: del,
    listMeta,
    getTotalBytes,
    estimateStorage,
    cleanupOrphans,
  };
}

export const defaultImageStorage = createIndexedDbImageStorage();
