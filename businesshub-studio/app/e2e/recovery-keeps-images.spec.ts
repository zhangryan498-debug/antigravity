import { test, expect, type Page } from "@playwright/test";

const KEY = "businesshub-studio:v1";
const DAY = 24 * 60 * 60 * 1000;

/** Seed one stored image (well past any grace window) straight into IndexedDB. */
async function seedOldImage(page: Page, id: string) {
  await page.goto("/");
  await page.evaluate(
    async ({ id, createdAt }) => {
      window.localStorage.clear();
      await new Promise<void>((resolve) => {
        const req = window.indexedDB.deleteDatabase("businesshub-media:v1");
        req.onsuccess = req.onerror = req.onblocked = () => resolve();
      });
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = window.indexedDB.open("businesshub-media:v1", 1);
        req.onupgradeneeded = () => {
          const store = req.result.createObjectStore("blobs", {
            keyPath: "id",
          });
          store.createIndex("createdAt", "createdAt", { unique: false });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("blobs", "readwrite");
        tx.objectStore("blobs").put({
          id,
          blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
          mime: "image/png",
          bytes: 3,
          width: 1,
          height: 1,
          createdAt,
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { id, createdAt: Date.now() - 400 * DAY },
  );
}

async function storedIds(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const req = window.indexedDB.open("businesshub-media:v1", 1);
        req.onsuccess = () => {
          const db = req.result;
          const all = db.transaction("blobs").objectStore("blobs").getAllKeys();
          all.onsuccess = () => {
            db.close();
            resolve(all.result as string[]);
          };
          all.onerror = () => reject(all.error);
        };
        req.onerror = () => reject(req.error);
      }),
  );
}

const CASES = [
  {
    kind: "corrupt",
    raw: '{"schemaVersion":1,"products":[{"id":"p1","media":[{"id":"img-recoverable"',
  },
  {
    kind: "legacy",
    raw: JSON.stringify({
      schemaVersion: 0,
      products: [{ id: "p1", media: [{ id: "img-recoverable" }] }],
    }),
  },
] as const;

for (const c of CASES) {
  test(`U-12: ${c.kind} start-up keeps stored images (no orphan cleanup during recovery)`, async ({
    page,
  }) => {
    await seedOldImage(page, "img-recoverable");
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, c.raw]);
    await page.reload();
    await expect(
      page.getByRole("alertdialog", { name: "数据读取异常" }),
    ).toBeVisible();
    // Cleanup (if it ran) is async after mount; give it ample time to finish.
    await page.waitForTimeout(1500);
    expect(await storedIds(page)).toEqual(["img-recoverable"]);
  });
}

test("U-12: image usage shows that images stay on this device", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("media-usage-pill")).toBeVisible();
  await expect(page.getByTestId("images-local-label")).toHaveText(
    "Images stay on this device",
  );
});
