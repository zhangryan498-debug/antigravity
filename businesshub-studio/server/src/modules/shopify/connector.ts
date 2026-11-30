import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import {
  DEFAULT_CLIENT_USER_AGENT,
} from "../ai/providers.js";
import type {
  Product,
  ShopifyProductMapping,
  StudioState,
} from "../../contracts.js";

function deriveEncryptionKey(rawSecret?: string): Buffer {
  const seed =
    rawSecret?.trim() ||
    process.env.SHOPIFY_TOKEN_SECRET?.trim() ||
    "businesshub-dev-local-secret-do-not-use-in-prod";
  return createHash("sha256").update(seed).digest();
}

export function encryptCredential(plaintext: string, rawSecret?: string): string {
  const key = deriveEncryptionKey(rawSecret);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptCredential(ciphertext: string, rawSecret?: string): string {
  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("凭据密文格式非法");
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const key = deriveEncryptionKey(rawSecret);
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function maskToken(raw?: string): string {
  if (!raw) return "（沙箱模拟凭据）";
  if (raw.length <= 8) return "••••••••";
  return `${raw.slice(0, 6)}••••${raw.slice(-4)}`;
}

export function verifyShopifyWebhookHmac(
  rawBody: Buffer,
  hmacHeader: string | undefined,
  webhookSecret: string,
): boolean {
  if (!hmacHeader || !webhookSecret) return false;
  const computed = createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("base64");
  const a = Buffer.from(computed, "utf8");
  const b = Buffer.from(hmacHeader.trim(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export type RemoteShopifyProduct = {
  shopifyProductId: string;
  shopifyVariantId: string;
  shopifyInventoryItemId: string;
  sku: string;
  title: string;
  description: string;
  seoTitle: string;
  category: string;
  priceCents: number;
  stock: number;
  updatedAt: string;
};

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 调用真实 Shopify Admin REST API（2024-10）或本地确定性沙箱店铺。
 * 沙箱模式仅用于开发与离线联调，界面显式标注「沙箱模拟店铺」，绝不冒充真实线上同步。
 */
export async function fetchShopifyRemoteCatalog(opts: {
  shopDomain: string;
  accessToken?: string;
  sandboxMode: boolean;
  sandboxRemoteStore?: Map<string, RemoteShopifyProduct>;
  fetchImpl?: typeof fetch;
}): Promise<RemoteShopifyProduct[]> {
  if (opts.sandboxMode) {
    if (opts.sandboxRemoteStore && opts.sandboxRemoteStore.size > 0) {
      return [...opts.sandboxRemoteStore.values()];
    }
    const now = new Date().toISOString();
    return [
      {
        shopifyProductId: "shp_prod_1001",
        shopifyVariantId: "shp_var_2001",
        shopifyInventoryItemId: "shp_inv_3001",
        sku: "AST-TOTE-001",
        title: "Aster Daily Tote",
        description:
          "重磅有机棉帆布日常托特包，内置笔记本隔层与黄铜按扣，兼顾通勤与短途出行。",
        seoTitle: "Aster Daily Tote | 有机棉通勤托特包",
        category: "Carry",
        priceCents: 12800,
        stock: 24,
        updatedAt: now,
      },
      {
        shopifyProductId: "shp_prod_1002",
        shopifyVariantId: "shp_var_2002",
        shopifyInventoryItemId: "shp_inv_3002",
        sku: "SHP-MUG-088",
        title: "Studio Stoneware Mug",
        description: "手工柴烧粗陶马克杯，容量 320ml，适合手冲咖啡与热茶。",
        seoTitle: "Studio Stoneware Mug | 手工粗陶咖啡杯",
        category: "Tableware",
        priceCents: 3800,
        stock: 15,
        updatedAt: now,
      },
    ];
  }

  if (!opts.accessToken) {
    throw new Error("缺少 Shopify Admin Access Token，无法连接真实店铺");
  }
  const fetcher = opts.fetchImpl ?? fetch;
  const url = `https://${opts.shopDomain}/admin/api/2024-10/products.json?limit=50`;
  const resp = await fetcher(url, {
    headers: {
      "X-Shopify-Access-Token": opts.accessToken,
      Accept: "application/json",
      "User-Agent": DEFAULT_CLIENT_USER_AGENT,
    },
  });
  if (resp.status === 429) {
    throw new Error("Shopify API 触发速率限制（429），请稍后重试");
  }
  if (!resp.ok) {
    throw new Error(`Shopify API 请求失败（HTTP ${resp.status}），请核对店铺域名与 Token 权限`);
  }
  const json = (await resp.json()) as {
    products?: Array<{
      id: number | string;
      title?: string;
      body_html?: string;
      product_type?: string;
      updated_at?: string;
      variants?: Array<{
        id: number | string;
        sku?: string;
        price?: string;
        inventory_quantity?: number;
        inventory_item_id?: number | string;
      }>;
    }>;
  };

  const list: RemoteShopifyProduct[] = [];
  for (const p of json.products ?? []) {
    const v = p.variants?.[0];
    if (!v) continue;
    const rawSku = (v.sku || `SHP-${p.id}`)
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, "-")
      .toUpperCase();
    const priceFloat = Number.parseFloat(v.price || "0");
    const priceCents = Math.max(100, Math.round((Number.isFinite(priceFloat) ? priceFloat : 1) * 100));
    list.push({
      shopifyProductId: String(p.id),
      shopifyVariantId: String(v.id),
      shopifyInventoryItemId: String(v.inventory_item_id ?? v.id),
      sku: rawSku.slice(0, 64),
      title: (p.title || "Untitled").slice(0, 120),
      description: stripHtmlTags(p.body_html || "").slice(0, 3000),
      seoTitle: (p.title || "Untitled").slice(0, 70),
      category: (p.product_type || "Shopify Imported").slice(0, 80),
      priceCents,
      stock: Math.max(0, Number(v.inventory_quantity ?? 0)),
      updatedAt: p.updated_at || new Date().toISOString(),
    });
  }
  return list;
}

export async function pushProductToShopifyRemote(opts: {
  shopDomain: string;
  accessToken?: string;
  sandboxMode: boolean;
  product: Product;
  existingMapping?: ShopifyProductMapping | null;
  sandboxRemoteStore?: Map<string, RemoteShopifyProduct>;
  fetchImpl?: typeof fetch;
}): Promise<RemoteShopifyProduct> {
  const { product, existingMapping } = opts;
  if (product.status !== "ready") {
    throw new Error(
      `商品「${product.name}」尚未通过人工审核（当前状态：${product.status}），禁止直接推送至 Shopify`,
    );
  }

  if (opts.sandboxMode) {
    const now = new Date().toISOString();
    const existingRemote = opts.sandboxRemoteStore?.get(product.sku);
    const remote: RemoteShopifyProduct = {
      shopifyProductId:
        existingMapping?.shopifyProductId ||
        existingRemote?.shopifyProductId ||
        `shp_prod_${product.sku.toLowerCase()}`,
      shopifyVariantId:
        existingMapping?.shopifyVariantId ||
        existingRemote?.shopifyVariantId ||
        `shp_var_${product.sku.toLowerCase()}`,
      shopifyInventoryItemId:
        existingMapping?.shopifyInventoryItemId ||
        existingRemote?.shopifyInventoryItemId ||
        `shp_inv_${product.sku.toLowerCase()}`,
      sku: product.sku,
      title: product.name,
      description: product.description,
      seoTitle: product.seoTitle,
      category: product.category,
      priceCents: product.priceCents,
      stock: product.stock,
      updatedAt: now,
    };
    opts.sandboxRemoteStore?.set(remote.sku, remote);
    return remote;
  }

  if (!opts.accessToken) {
    throw new Error("缺少 Shopify Admin Access Token，无法推送至真实店铺");
  }
  const fetcher = opts.fetchImpl ?? fetch;
  const endpoint = existingMapping?.shopifyProductId
    ? `https://${opts.shopDomain}/admin/api/2024-10/products/${encodeURIComponent(existingMapping.shopifyProductId)}.json`
    : `https://${opts.shopDomain}/admin/api/2024-10/products.json`;
  const method = existingMapping?.shopifyProductId ? "PUT" : "POST";

  const resp = await fetcher(endpoint, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": opts.accessToken,
      Accept: "application/json",
      "User-Agent": DEFAULT_CLIENT_USER_AGENT,
    },
    body: JSON.stringify({
      product: {
        ...(existingMapping?.shopifyProductId
          ? { id: existingMapping.shopifyProductId }
          : {}),
        title: product.name,
        body_html: product.description,
        product_type: product.category,
        metafields_global_title_tag: product.seoTitle,
        variants: [
          {
            ...(existingMapping?.shopifyVariantId
              ? { id: existingMapping.shopifyVariantId }
              : {}),
            sku: product.sku,
            price: (product.priceCents / 100).toFixed(2),
            inventory_quantity: product.stock,
          },
        ],
      },
    }),
  });

  if (!resp.ok) {
    throw new Error(`推送商品「${product.name}」至 Shopify 失败（HTTP ${resp.status}）`);
  }
  const body = (await resp.json()) as {
    product: {
      id: number | string;
      updated_at?: string;
      variants?: Array<{
        id: number | string;
        inventory_item_id?: number | string;
      }>;
    };
  };
  const v = body.product.variants?.[0];
  return {
    shopifyProductId: String(body.product.id),
    shopifyVariantId: String(v?.id ?? existingMapping?.shopifyVariantId ?? "0"),
    shopifyInventoryItemId: String(
      v?.inventory_item_id ?? existingMapping?.shopifyInventoryItemId ?? "0",
    ),
    sku: product.sku,
    title: product.name,
    description: product.description,
    seoTitle: product.seoTitle,
    category: product.category,
    priceCents: product.priceCents,
    stock: product.stock,
    updatedAt: body.product.updated_at || new Date().toISOString(),
  };
}

/**
 * 计算拉取合并结果与字段级双向冲突：
 * - 若本地不存在同映射或同 SKU 商品 -> 新增入本地目录（标记 review 待人工确认或 ready）
 * - 若存在映射且本地 `updatedAt > mapping.lastSyncedAt` 同时远端内容也偏离本地 -> 标记为 `conflict`，绝不静默覆盖本地编辑！
 * - 否则安全合入远端更新。
 */
export function reconcileShopifyPull(
  currentState: StudioState,
  existingMappings: ShopifyProductMapping[],
  remoteProducts: RemoteShopifyProduct[],
  tenantId: string,
): {
  nextState: StudioState;
  upsertedMappings: Array<Omit<ShopifyProductMapping, "id">>;
  importedCount: number;
  updatedCount: number;
  conflictCount: number;
} {
  const nextState: StudioState = JSON.parse(JSON.stringify(currentState));
  const now = new Date().toISOString();
  const upsertedMappings: Array<Omit<ShopifyProductMapping, "id">> = [];
  let importedCount = 0;
  let updatedCount = 0;
  let conflictCount = 0;

  for (const remote of remoteProducts) {
    const existingMap = existingMappings.find(
      (m) =>
        m.shopifyProductId === remote.shopifyProductId || m.sku === remote.sku,
    );
    const localProd = existingMap
      ? nextState.products.find((p) => p.id === existingMap.localProductId)
      : nextState.products.find((p) => p.sku === remote.sku);

    if (!localProd) {
      const newId = `p-shp-${remote.sku.toLowerCase().replace(/[^a-z0-9_-]/g, "")}`;
      nextState.products.unshift({
        id: newId,
        name: remote.title,
        sku: remote.sku,
        category: remote.category,
        priceCents: remote.priceCents,
        stock: remote.stock,
        description: remote.description,
        seoTitle: remote.seoTitle,
        status:
          remote.description.trim() && remote.seoTitle.trim()
            ? "ready"
            : "draft",
        updatedAt: remote.updatedAt,
        palette: "stone",
      });
      upsertedMappings.push({
        tenantId,
        localProductId: newId,
        sku: remote.sku,
        shopifyProductId: remote.shopifyProductId,
        shopifyVariantId: remote.shopifyVariantId,
        shopifyInventoryItemId: remote.shopifyInventoryItemId,
        lastSyncedAt: now,
        remoteUpdatedAt: remote.updatedAt,
        syncStatus: "synced",
      });
      importedCount += 1;
      continue;
    }

    const diffFields: Array<{
      field: "name" | "description" | "seoTitle" | "priceCents" | "stock";
      localValue: string | number;
      remoteValue: string | number;
    }> = [];
    if (localProd.name !== remote.title) {
      diffFields.push({
        field: "name",
        localValue: localProd.name,
        remoteValue: remote.title,
      });
    }
    if (localProd.description !== remote.description) {
      diffFields.push({
        field: "description",
        localValue: localProd.description,
        remoteValue: remote.description,
      });
    }
    if (localProd.seoTitle !== remote.seoTitle) {
      diffFields.push({
        field: "seoTitle",
        localValue: localProd.seoTitle,
        remoteValue: remote.seoTitle,
      });
    }
    if (localProd.priceCents !== remote.priceCents) {
      diffFields.push({
        field: "priceCents",
        localValue: localProd.priceCents,
        remoteValue: remote.priceCents,
      });
    }
    if (localProd.stock !== remote.stock) {
      diffFields.push({
        field: "stock",
        localValue: localProd.stock,
        remoteValue: remote.stock,
      });
    }

    const localEditedSinceLastSync = existingMap
      ? Date.parse(localProd.updatedAt) > Date.parse(existingMap.lastSyncedAt)
      : true;

    if (diffFields.length > 0 && localEditedSinceLastSync) {
      conflictCount += 1;
      upsertedMappings.push({
        tenantId,
        localProductId: localProd.id,
        sku: localProd.sku,
        shopifyProductId: remote.shopifyProductId,
        shopifyVariantId: remote.shopifyVariantId,
        shopifyInventoryItemId: remote.shopifyInventoryItemId,
        lastSyncedAt: existingMap?.lastSyncedAt ?? now,
        remoteUpdatedAt: remote.updatedAt,
        syncStatus: "conflict",
        conflict: {
          detectedAt: now,
          fields: diffFields,
          remoteSnapshot: {
            title: remote.title,
            description: remote.description,
            seoTitle: remote.seoTitle,
            priceCents: remote.priceCents,
            stock: remote.stock,
            updatedAt: remote.updatedAt,
          },
        },
      });
    } else {
      if (diffFields.length > 0) {
        localProd.name = remote.title;
        localProd.description = remote.description;
        localProd.seoTitle = remote.seoTitle;
        localProd.priceCents = remote.priceCents;
        localProd.stock = remote.stock;
        localProd.updatedAt = now;
        updatedCount += 1;
      }
      upsertedMappings.push({
        tenantId,
        localProductId: localProd.id,
        sku: localProd.sku,
        shopifyProductId: remote.shopifyProductId,
        shopifyVariantId: remote.shopifyVariantId,
        shopifyInventoryItemId: remote.shopifyInventoryItemId,
        lastSyncedAt: now,
        remoteUpdatedAt: remote.updatedAt,
        syncStatus: "synced",
      });
    }
  }

  return {
    nextState,
    upsertedMappings,
    importedCount,
    updatedCount,
    conflictCount,
  };
}
