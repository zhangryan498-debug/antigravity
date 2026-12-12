import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSeed } from "./seed";
import {
  addProduct,
  approveProduct,
  clearState,
  toggleWorkflow,
  createRelease,
  generateSite,
  loadState,
  runWorkflow,
  dismissOnboarding,
  markOnboarding,
  restartOnboarding,
  saveState,
  updateProduct,
} from "./store";
import { productInputSchema, stateSchema } from "./model";

const input = {
  name: "Studio Tray",
  sku: "TRAY-001",
  category: "Home",
  priceCents: 6400,
  stock: 4,
  description: "",
  seoTitle: "",
};

describe("BusinessHub domain operations", () => {
  it('requires content before approval and rejects duplicate SKU', () => {
    const seed = createSeed();
    expect(() => approveProduct(seed, 'p-shirt')).toThrow();
    expect(approveProduct(seed, 'p-ceramic').products.find(p => p.id === 'p-ceramic')?.status).toBe('ready');
    expect(() => addProduct(seed, {...input, sku: 'ast-tote-001'})).toThrow();
  });
  it('blocks premature release and isolates snapshots', () => {
    const seed = createSeed();
    expect(() => createRelease(seed)).toThrow();
    const released = createRelease(generateSite(seed, seed.site));
    released.site.headline = 'Changed';
    expect(released.releases[0].site.headline).not.toBe('Changed');
    released.products[0].status = 'review';
    expect(() => createRelease(released)).toThrow();
  });
  it('does not run paused workflows and deduplicates readiness tasks', () => {
    const seed = createSeed();
    expect(runWorkflow(seed, 'readiness')).toBe(seed);
    const enabled = toggleWorkflow(seed, 'readiness');
    const run = runWorkflow(runWorkflow(enabled, 'readiness'), 'readiness');
    expect(run.tasks.filter(t => t.dedupeKey === 'readiness:site:site-default' && t.linkedSiteId === 'site-default')).toHaveLength(1);
  });
  it("validates product input and normalizes the sku", () => {
    expect(productInputSchema.parse(input).sku).toBe("TRAY-001");
    expect(() =>
      productInputSchema.parse({ ...input, priceCents: 0 }),
    ).toThrow();
    expect(() =>
      productInputSchema.parse({ ...input, sku: "bad sku" }),
    ).toThrow();
  });

  it("adds and updates products without mutating the source snapshot", () => {
    const seed = createSeed();
    const added = addProduct(seed, input);
    expect(added.products).toHaveLength(seed.products.length + 1);
    expect(seed.products).toHaveLength(5);
    const updated = updateProduct(added, added.products[0].id, {
      ...input,
      name: "Updated Tray",
      stock: 12,
    });
    expect(updated.products[0].name).toBe("Updated Tray");
    expect(updated.products[0].status).toBe("review");
    expect(added.products[0].name).not.toBe("Updated Tray");
  });

  it("is idempotent for low stock automation task creation", () => {
    const seed = createSeed();
    const first = runWorkflow(seed, "stock");
    const second = runWorkflow(first, "stock");
    expect(
      first.tasks.filter((task) => task.source === "低库存检查"),
    ).toHaveLength(2);
    expect(
      second.tasks.filter((task) => task.source === "低库存检查"),
    ).toHaveLength(2);
    expect(second.runs).toHaveLength(2);
  });

  it("creates a site review task and a versioned release snapshot", () => {
    const seed = createSeed();
    const draft = { ...seed.site, headline: "A new point of view." };
    const generated = generateSite(seed, draft);
    expect(generated.site.generated).toBe(true);
    expect(generated.tasks[0].source).toBe("站点生成");
    const released = createRelease(generated);
    expect(released.releases[0].version).toBe(1);
    expect(released.releases[0].site.headline).toBe("A new point of view.");
  });
});

// --- O3 reinforcement (task #12): storage read branches, duplicate SKU on
// update, content rule, immutability. These pin the CURRENT behavior; when
// O2 (task #13) changes loadState to explicit corruption protection, these
// tests must be updated in that card (see #12 thread coordination note).

const STORAGE_KEY = "businesshub-studio:v1";

function createStorageMock() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string): string | null =>
      data.has(key) ? (data.get(key) as string) : null,
    setItem: (key: string, value: string): void => {
      data.set(key, String(value));
    },
    removeItem: (key: string): void => {
      data.delete(key);
    },
    clear: (): void => {
      data.clear();
    },
    key: (index: number): string | null =>
      Array.from(data.keys())[index] ?? null,
    get length(): number {
      return data.size;
    },
  };
}

const seedIds = () => createSeed().products.map((p) => p.id);

describe("loadState storage read branches (current behavior)", () => {
  let storage: ReturnType<typeof createStorageMock>;
  beforeEach(() => {
    storage = createStorageMock();
    vi.stubGlobal("window", { localStorage: storage });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns seed when storage is empty", () => {
    const loaded = loadState();
    expect(loaded.schemaVersion).toBe(1);
    expect(loaded.products.map((p) => p.id)).toEqual(seedIds());
  });

  it("returns seed on corrupted JSON without throwing", () => {
    storage.setItem(STORAGE_KEY, "{definitely not json");
    const loaded = loadState();
    expect(loaded.products.map((p) => p.id)).toEqual(seedIds());
  });

  it("returns seed on old schemaVersion", () => {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...createSeed(), schemaVersion: 0 }),
    );
    expect(loadState().products.map((p) => p.id)).toEqual(seedIds());
  });

  it("returns seed on schema-invalid payload", () => {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, products: "nope" }),
    );
    expect(loadState().products.map((p) => p.id)).toEqual(seedIds());
  });

  it("round-trips a valid saved state", () => {
    const saved = createSeed();
    saved.products[0].name = "Renamed Tote";
    saveState(saved);
    expect(loadState()).toEqual(saved);
  });

  it("clearState removes the key and returns seed", () => {
    saveState(createSeed());
    const cleared = clearState();
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
    expect(cleared.products.map((p) => p.id)).toEqual(seedIds());
  });

  it("returns seed when window is undefined", () => {
    vi.stubGlobal("window", undefined);
    expect(loadState().products.map((p) => p.id)).toEqual(seedIds());
  });
});

describe("updateProduct SKU uniqueness", () => {
  it("rejects updating to another product's SKU and leaves state unchanged", () => {
    const seed = createSeed();
    const before = JSON.stringify(seed);
    expect(() =>
      updateProduct(seed, "p-ceramic", { ...input, sku: "AST-TOTE-001" }),
    ).toThrow("SKU 已存在");
    expect(JSON.stringify(seed)).toBe(before);
  });

  it("allows a product to keep its own SKU on update", () => {
    const seed = createSeed();
    const updated = updateProduct(seed, "p-tote", {
      ...input,
      sku: "AST-TOTE-001",
      name: "Tote v2",
    });
    const tote = updated.products.find((p) => p.id === "p-tote");
    expect(tote?.name).toBe("Tote v2");
    expect(tote?.status).toBe("review");
  });
});

describe("content workflow rule", () => {
  it("creates a task for each product missing description or SEO title", () => {
    const seed = createSeed();
    const run = runWorkflow(seed, "content");
    const contentTasks = run.tasks.filter(
      (t) => t.dedupeKey === "content-p-shirt",
    );
    expect(contentTasks).toHaveLength(1);
    expect(contentTasks[0].title).toBe("补全内容：Noma Linen Shirt");
    expect(contentTasks[0].source).toBe("商品内容检查");
    expect(contentTasks[0].priority).toBe("normal");
    expect(run.runs[0].createdTasks).toBe(1);
  });

  it("deduplicates content tasks across runs", () => {
    const seed = createSeed();
    const first = runWorkflow(seed, "content");
    const second = runWorkflow(first, "content");
    expect(
      second.tasks.filter((t) => t.dedupeKey === "content-p-shirt"),
    ).toHaveLength(1);
    expect(second.runs).toHaveLength(2);
    expect(second.runs[0].createdTasks).toBe(0);
  });

  it("does not run when paused", () => {
    const seed = createSeed();
    const paused = toggleWorkflow(seed, "content");
    expect(runWorkflow(paused, "content")).toBe(paused);
  });

  it("does not mutate the source state", () => {
    const seed = createSeed();
    const before = JSON.stringify(seed);
    runWorkflow(seed, "content");
    expect(JSON.stringify(seed)).toBe(before);
  });
});

describe("immutability of remaining domain operations", () => {
  it("toggleWorkflow does not mutate the source", () => {
    const seed = createSeed();
    const before = JSON.stringify(seed);
    toggleWorkflow(seed, "stock");
    expect(JSON.stringify(seed)).toBe(before);
  });

  it("generateSite does not mutate the source", () => {
    const seed = createSeed();
    const before = JSON.stringify(seed);
    generateSite(seed, seed.site);
    expect(JSON.stringify(seed)).toBe(before);
  });

  it("runWorkflow stock does not mutate the source", () => {
    const seed = createSeed();
    const before = JSON.stringify(seed);
    runWorkflow(seed, "stock");
    expect(JSON.stringify(seed)).toBe(before);
  });

  it("approveProduct does not mutate the source", () => {
    const seed = createSeed();
    const before = JSON.stringify(seed);
    approveProduct(seed, "p-ceramic");
    expect(JSON.stringify(seed)).toBe(before);
  });

  it("createRelease does not mutate the source", () => {
    const seed = createSeed();
    const generated = generateSite(seed, seed.site);
    const before = JSON.stringify(generated);
    createRelease(generated);
    expect(JSON.stringify(generated)).toBe(before);
  });
});

describe("N2 product media persistence & backward compatibility (AC-N2-15)", () => {
  it("parses legacy data without media key and preserves media roundtrip without zod stripping", () => {
    const storage = createStorageMock();
    vi.stubGlobal("window", { localStorage: storage });
    try {
      const legacy = createSeed();
      saveState(legacy);
      const loadedLegacy = loadState();
      expect(loadedLegacy.products[0].media).toBeUndefined();

      const withMedia = updateProduct(loadedLegacy, loadedLegacy.products[0].id, {
        name: loadedLegacy.products[0].name,
        sku: loadedLegacy.products[0].sku,
        category: loadedLegacy.products[0].category,
        priceCents: loadedLegacy.products[0].priceCents,
        stock: loadedLegacy.products[0].stock,
        description: loadedLegacy.products[0].description,
        seoTitle: loadedLegacy.products[0].seoTitle,
        media: [
          {
            id: "media-001",
            alt: "米色帆布托特包正面",
            order: 0,
            mime: "image/png",
            bytes: 1234,
            width: 800,
            height: 800,
          },
        ],
      });
      saveState(withMedia);
      const reloaded = loadState();
      expect(reloaded.products[0].media).toHaveLength(1);
      expect(reloaded.products[0].media?.[0].id).toBe("media-001");
      expect(reloaded.products[0].media?.[0].alt).toBe("米色帆布托特包正面");

      // 仅更新文本字段（未传 media）时保留已有 media，不静默清空
      const textOnly = updateProduct(reloaded, reloaded.products[0].id, {
        name: "Renamed Tote",
        sku: reloaded.products[0].sku,
        category: reloaded.products[0].category,
        priceCents: reloaded.products[0].priceCents,
        stock: reloaded.products[0].stock,
        description: reloaded.products[0].description,
        seoTitle: reloaded.products[0].seoTitle,
      });
      expect(textOnly.products[0].media?.[0].id).toBe("media-001");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("N5 onboarding state contract & backward compatibility (AC-N5-13)", () => {
  it("round-trips onboarding timestamps via stateSchema.parse, allows legacy state without onboarding, and rejects invalid dismissedAt", () => {
    const legacy = createSeed();
    const parsedLegacy = stateSchema.parse(legacy);
    expect(parsedLegacy.onboarding).toBeUndefined();

    const now = "2026-11-24T20:00:00.000Z";
    const seen = markOnboarding(legacy, { seenAt: now });
    expect(legacy.onboarding).toBeUndefined();
    const dismissed = dismissOnboarding(seen, "2026-11-24T20:05:00.000Z");
    const roundtrip = stateSchema.parse(JSON.parse(JSON.stringify(dismissed)));
    expect(roundtrip.onboarding).toEqual({
      seenAt: now,
      dismissedAt: "2026-11-24T20:05:00.000Z",
    });

    const restarted = restartOnboarding(roundtrip, "2026-11-24T20:10:00.000Z");
    expect(restarted.onboarding?.seenAt).toBe(now);
    expect(restarted.onboarding?.dismissedAt).toBeUndefined();

    expect(() =>
      stateSchema.parse({
        ...legacy,
        onboarding: { dismissedAt: "not-an-iso-timestamp" },
      }),
    ).toThrow();
  });
});
