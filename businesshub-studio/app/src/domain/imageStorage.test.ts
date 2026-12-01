import { afterEach, describe, expect, it, vi } from "vitest";
import {
  IMAGE_DB_NAME,
  IMAGE_STORE_NAME,
  ImageQuotaError,
  ORPHAN_GRACE_MS,
  createIndexedDbImageStorage,
  runStartupOrphanCleanup,
  shouldRunStartupOrphanCleanup,
  type StoredImageRecord,
} from "./imageStorage";

/** 最小内存 IndexedDB 假实现（零第三方依赖，用于验证 CRUD、配额异常与孤儿清理）。 */
function installMockIndexedDB(opts?: { throwQuotaOnAdd?: boolean }) {
  const stores = new Map<string, Map<string, StoredImageRecord>>();
  const createdStores: string[] = [];

  const makeReq = <T,>(run: () => T) => {
    const req: Record<string, unknown> = {
      result: undefined,
      error: null,
      onsuccess: null,
      onerror: null,
    };
    queueMicrotask(() => {
      try {
        req.result = run();
        if (typeof req.onsuccess === "function") (req.onsuccess as () => void)();
      } catch (err) {
        req.error = err;
        if (typeof req.onerror === "function") (req.onerror as () => void)();
      }
    });
    return req as unknown as IDBRequest<T>;
  };

  const mockIdb = {
    open(name: string) {
      const openReq: Record<string, unknown> = {
        result: undefined,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };
      if (!stores.has(name)) stores.set(name, new Map());
      const bucket = stores.get(name)!;
      const db = {
        objectStoreNames: {
          contains: (s: string) => createdStores.includes(s),
        },
        createObjectStore(s: string) {
          createdStores.push(s);
          return { createIndex: () => {} };
        },
        transaction() {
          const tx: Record<string, unknown> = {
            error: null,
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore() {
              return {
                add(record: StoredImageRecord) {
                  return makeReq(() => {
                    if (opts?.throwQuotaOnAdd) {
                      const err = new Error("Quota exceeded");
                      err.name = "QuotaExceededError";
                      tx.error = err;
                      queueMicrotask(() => {
                        if (typeof tx.onerror === "function") (tx.onerror as () => void)();
                      });
                      throw err;
                    }
                    bucket.set(record.id, record);
                    queueMicrotask(() => {
                      if (typeof tx.oncomplete === "function") (tx.oncomplete as () => void)();
                    });
                    return record.id;
                  });
                },
                get(id: string) {
                  return makeReq(() => bucket.get(id));
                },
                getAll() {
                  return makeReq(() => [...bucket.values()]);
                },
                delete(id: string) {
                  return makeReq(() => {
                    bucket.delete(id);
                    queueMicrotask(() => {
                      if (typeof tx.oncomplete === "function") (tx.oncomplete as () => void)();
                    });
                    return undefined;
                  });
                },
              };
            },
          };
          return tx;
        },
        close() {},
      };
      queueMicrotask(() => {
        openReq.result = db;
        if (typeof openReq.onupgradeneeded === "function") {
          (openReq.onupgradeneeded as () => void)();
        }
        if (typeof openReq.onsuccess === "function") {
          (openReq.onsuccess as () => void)();
        }
      });
      return openReq as unknown as IDBOpenDBRequest;
    },
  };

  vi.stubGlobal("indexedDB", mockIdb);
  return { stores, createdStores };
}

function makeRecord(id: string, createdAt = Date.now(), bytes = 1024): StoredImageRecord {
  return {
    id,
    blob: new Blob([new Uint8Array(bytes)], { type: "image/png" }),
    mime: "image/png",
    bytes,
    width: 100,
    height: 100,
    createdAt,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("N2 imageStorage (IndexedDB businesshub-media:v1, AC-N2-4, §5.6)", () => {
  it("stores, reads, lists and deletes records in businesshub-media:v1", async () => {
    const { createdStores } = installMockIndexedDB();
    const storage = createIndexedDbImageStorage();
    const rec = makeRecord("img-1", 1000, 2048);

    await storage.put(rec);
    expect(createdStores).toContain(IMAGE_STORE_NAME);
    expect(IMAGE_DB_NAME).toBe("businesshub-media:v1");

    const loaded = await storage.get("img-1");
    expect(loaded?.id).toBe("img-1");
    expect(loaded?.bytes).toBe(2048);

    const total = await storage.getTotalBytes();
    expect(total).toBe(2048);

    await storage.delete("img-1");
    expect(await storage.get("img-1")).toBeNull();
  });

  it("throws ImageQuotaError when IDBObjectStore.add throws QuotaExceededError (AC-N2-4)", async () => {
    installMockIndexedDB({ throwQuotaOnAdd: true });
    const storage = createIndexedDbImageStorage();

    await expect(
      storage.put(makeRecord("img-big", Date.now(), 4.8 * 1024 * 1024)),
    ).rejects.toThrow(ImageQuotaError);

    try {
      await storage.put(makeRecord("img-big-2", Date.now(), 4.8 * 1024 * 1024));
    } catch (err) {
      expect(err).toBeInstanceOf(ImageQuotaError);
      expect((err as Error).message).toContain("浏览器本地空间不足");
      expect((err as Error).message).toContain("4.8 MB");
    }
  });

  it("respects 90-day orphan grace window and cleans up only expired unreferenced blobs (§5.6, D2d)", async () => {
    installMockIndexedDB();
    const storage = createIndexedDbImageStorage();
    const now = 1_700_000_000_000;
    const DAY = 24 * 60 * 60 * 1000;

    expect(ORPHAN_GRACE_MS).toBe(90 * DAY);
    await storage.put(makeRecord("referenced", now - 400 * DAY));
    await storage.put(makeRecord("recent-orphan", now - 60_000));
    await storage.put(makeRecord("orphan-89d", now - 89 * DAY));
    await storage.put(makeRecord("orphan-91d", now - 91 * DAY));

    const removed = await storage.cleanupOrphans(new Set(["referenced"]), now);
    expect(removed).toEqual(["orphan-91d"]);
    expect(await storage.get("referenced")).not.toBeNull();
    expect(await storage.get("recent-orphan")).not.toBeNull();
    expect(await storage.get("orphan-89d")).not.toBeNull();
    expect(await storage.get("orphan-91d")).toBeNull();
  });
});

describe("U-12 start-up orphan cleanup gate", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const now = 1_700_000_000_000;

  it.each(["corrupt", "legacy"] as const)(
    "%s boot deletes nothing, even very old unreferenced blobs",
    async (bootKind) => {
      installMockIndexedDB();
      const storage = createIndexedDbImageStorage();
      await storage.put(makeRecord("recoverable", now - 400 * DAY));
      const removed = await runStartupOrphanCleanup(storage, {
        bootKind,
        recoveryPending: true,
        referencedIds: new Set(),
        now,
      });
      expect(removed).toEqual([]);
      expect(await storage.get("recoverable")).not.toBeNull();
    },
  );

  it("does not run while a recovery is pending, whatever the boot kind", () => {
    expect(
      shouldRunStartupOrphanCleanup({ bootKind: "ok", recoveryPending: true }),
    ).toBe(false);
    expect(
      shouldRunStartupOrphanCleanup({ bootKind: "ok", recoveryPending: false }),
    ).toBe(true);
    expect(
      shouldRunStartupOrphanCleanup({
        bootKind: "empty",
        recoveryPending: false,
      }),
    ).toBe(true);
  });

  it("ok boot still cleans 91-day orphans and keeps 89-day ones", async () => {
    installMockIndexedDB();
    const storage = createIndexedDbImageStorage();
    await storage.put(makeRecord("orphan-89d", now - 89 * DAY));
    await storage.put(makeRecord("orphan-91d", now - 91 * DAY));
    const removed = await runStartupOrphanCleanup(storage, {
      bootKind: "ok",
      recoveryPending: false,
      referencedIds: new Set(),
      now,
    });
    expect(removed).toEqual(["orphan-91d"]);
  });
});
