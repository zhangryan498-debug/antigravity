import { afterEach, describe, expect, it, vi } from "vitest";
import { createSeed } from "./seed";
import { clearState, loadState, saveState, generateSite, createRelease } from "./store";
import {
  BACKUP_MEDIA_NOTICE,
  STORAGE_KEY,
  collectReferencedMediaIds,
  findMissingMediaRefs,
  inspectStorage,
  parseBackup,
  serializeBackup,
} from "./backup";

/**
 * O2 数据安全单测：判别式读取四分支、备份往返、非法导入拒绝、不静默覆盖。
 * 口径（#13 thread seq2/seq6）：loadState 行为不动（#12 钉住），
 * 显式保护在 backup.ts + App 层；本文件钉住新契约与 store 的互操作。
 */

function mockWindow(initial?: string) {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set(STORAGE_KEY, initial);
  const setItem = vi.fn((key: string, value: string) => {
    map.set(key, value);
  });
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem,
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
  vi.stubGlobal("window", { localStorage: storage });
  return { map, setItem };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("O2 backup roundtrip", () => {
  it("exports and re-imports the full state with 100% fidelity", () => {
    const seed = createSeed();
    const text = serializeBackup(seed);
    const result = parseBackup(text);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.state).toEqual(seed);
  });

  it("roundtrips a state with releases, tasks and runs", () => {
    const seed = createSeed();
    const released = createRelease(generateSite(seed, seed.site));
    const result = parseBackup(serializeBackup(released));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state).toEqual(released);
      expect(result.state.releases).toHaveLength(1);
      expect(result.state.schemaVersion).toBe(1);
    }
  });

  it("interops with store.saveState/loadState on the same storage key", () => {
    const seed = createSeed();
    mockWindow();
    saveState(seed);
    const inspection = inspectStorage();
    expect(inspection.kind).toBe("ok");
    if (inspection.kind === "ok") expect(inspection.state).toEqual(seed);
    expect(loadState()).toEqual(seed);
  });
});

describe("O2 inspectStorage branches", () => {
  it("returns empty when nothing is stored", () => {
    mockWindow();
    expect(inspectStorage().kind).toBe("empty");
  });

  it("returns empty without window (SSR/memory mode)", () => {
    vi.stubGlobal("window", undefined);
    expect(inspectStorage().kind).toBe("empty");
  });

  it("flags corrupt JSON and preserves the raw string", () => {
    const raw = '{"broken":';
    mockWindow(raw);
    const inspection = inspectStorage();
    expect(inspection.kind).toBe("corrupt");
    if (inspection.kind === "corrupt") {
      expect(inspection.raw).toBe(raw);
      expect(inspection.reason).toContain("JSON");
    }
  });

  it("flags legacy schemaVersion and preserves the raw string", () => {
    const raw = JSON.stringify({ ...createSeed(), schemaVersion: 0 });
    mockWindow(raw);
    const inspection = inspectStorage();
    expect(inspection.kind).toBe("legacy");
    if (inspection.kind === "legacy") {
      expect(inspection.version).toBe(0);
      expect(inspection.raw).toBe(raw);
    }
  });

  it("flags schema-invalid payload as corrupt with a field reason", () => {
    const bad = createSeed();
    bad.products[0].priceCents = -5;
    mockWindow(JSON.stringify(bad));
    const inspection = inspectStorage();
    expect(inspection.kind).toBe("corrupt");
    if (inspection.kind === "corrupt") {
      expect(inspection.reason).toContain("priceCents");
    }
  });

  it("never writes demo seed over corrupt data (no silent overwrite)", () => {
    const raw = "not-json-at-all";
    const { map, setItem } = mockWindow(raw);
    const inspection = inspectStorage();
    expect(inspection.kind).toBe("corrupt");
    expect(setItem).not.toHaveBeenCalled();
    expect(map.get(STORAGE_KEY)).toBe(raw);
  });

  it("clearState empties storage and inspectStorage reports empty", () => {
    mockWindow();
    saveState(createSeed());
    clearState();
    expect(inspectStorage().kind).toBe("empty");
  });
});

describe("O2 parseBackup rejection", () => {
  it("rejects invalid JSON without throwing", () => {
    const result = parseBackup("{oops");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("JSON");
  });

  it("rejects legacy versions with an explicit reason", () => {
    const result = parseBackup(
      JSON.stringify({ ...createSeed(), schemaVersion: 2 }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("schemaVersion=2");
  });

  it("rejects schema-invalid backups and names the failing field", () => {
    const bad = createSeed();
    bad.products[0].priceCents = -1;
    const result = parseBackup(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("priceCents");
  });

  it("rejects hostile non-object payloads safely", () => {
    for (const text of ["null", "[]", '"str"', "{}", "42"]) {
      const result = parseBackup(text);
      expect(result.ok).toBe(false);
    }
  });
});

describe("N2 backup media compatibility (AC-N2-11, AC-N2-12)", () => {
  it("serializes media references without data:image inline base64 and provides explicit notice (AC-N2-11)", () => {
    const seed = createSeed();
    seed.products[0].media = [
      { id: "img-a", alt: "主图", order: 0, mime: "image/jpeg", bytes: 4096 },
    ];
    const json = serializeBackup(seed);
    expect(json).not.toContain("data:image");
    expect(BACKUP_MEDIA_NOTICE).toContain("不含图片文件");

    const parsed = parseBackup(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.products[0].media?.[0].id).toBe("img-a");
      expect([...collectReferencedMediaIds(parsed.state)]).toEqual(["img-a"]);
    }
  });

  it("detects missing local blobs after importing backup on a fresh device (AC-N2-12)", () => {
    const seed = createSeed();
    seed.products[0].media = [
      { id: "missing-1", alt: "缺失图", order: 0, mime: "image/png", bytes: 2048 },
      { id: "present-1", alt: "已有图", order: 1, mime: "image/png", bytes: 1024 },
    ];
    const missing = findMissingMediaRefs(seed, new Set(["present-1"]));
    expect(missing).toHaveLength(1);
    expect(missing[0].productId).toBe(seed.products[0].id);
    expect(missing[0].missingIds).toEqual(["missing-1"]);
  });
});
