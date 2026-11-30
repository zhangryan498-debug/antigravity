import type { StudioState } from "./model";

export function createSeed(): StudioState {
  const updatedAt = new Date().toISOString();
  return {
    schemaVersion: 1,
    products: [
      {
        id: "p-tote",
        name: "Aster Daily Tote",
        sku: "AST-TOTE-001",
        category: "Bags · Essentials",
        priceCents: 12800,
        stock: 24,
        description:
          "A considered everyday carry. Explore the Aster collection and find the details that suit your daily routine.",
        seoTitle: "Aster Daily Tote | Atelier Noma",
        status: "ready",
        palette: "sand",
        updatedAt,
      },
      {
        id: "p-ceramic",
        name: "Form 01 Ceramic Set",
        sku: "FORM-CER-004",
        category: "Home · Tableware",
        priceCents: 8600,
        stock: 8,
        description:
          "A quiet addition to your table. Review dimensions and care instructions before making it part of your everyday.",
        seoTitle: "Form 01 Ceramic Set | Atelier Noma",
        status: "review",
        palette: "stone",
        updatedAt,
      },
      {
        id: "p-shirt",
        name: "Noma Linen Shirt",
        sku: "NOMA-LIN-020",
        category: "Apparel · New",
        priceCents: 11200,
        stock: 32,
        description: "",
        seoTitle: "",
        status: "draft",
        palette: "clay",
        updatedAt,
      },
      {
        id: "p-candle",
        name: "Moss Candle No. 3",
        sku: "MOSS-CND-003",
        category: "Home · Scent",
        priceCents: 4200,
        stock: 6,
        description:
          "Discover Moss Candle No. 3, part of our collection of objects for everyday spaces.",
        seoTitle: "Moss Candle No. 3 | Atelier Noma",
        status: "ready",
        palette: "sage",
        updatedAt,
      },
      {
        id: "p-lamp",
        name: "Arc Desk Lamp",
        sku: "ARC-LMP-011",
        category: "Home · Lighting",
        priceCents: 17600,
        stock: 18,
        description:
          "Discover the Arc Desk Lamp. A distinctive addition to the desk and a starting point for your next workspace.",
        seoTitle: "Arc Desk Lamp | Atelier Noma",
        status: "ready",
        palette: "stone",
        updatedAt,
      },
    ],
    site: {
      brand: "NOMA",
      template: "atelier",
      kicker: "OBJECTS FOR EVERYDAY LIVING",
      headline: "Things with\na point of view.",
      description:
        "A thoughtful edit of objects for the everyday. Discover your next favorite.",
      cta: "Explore collection",
      generated: false,
      productIds: [],
    },
    workflows: [
      {
        id: "stock",
        name: "低库存检查",
        description: "库存低于 10 时创建补货任务；不修改价格或库存。",
        enabled: true,
      },
      {
        id: "content",
        name: "商品内容检查",
        description: "发现缺少描述或 SEO 标题的商品，创建补全任务。",
        enabled: true,
      },
      {
        id: "readiness",
        name: "发布就绪检查",
        description: "将站点草稿的阻断项转化为待处理任务。",
        enabled: false,
      },
    ],
    tasks: [
      {
        id: "task-review",
        title: "审核 Form 01 商品描述",
        source: "商品审核",
        state: "todo",
        priority: "high",
      },
      {
        id: "task-brand",
        title: "确认首页品牌表达",
        source: "站点搭建",
        state: "doing",
        priority: "normal",
      },
      {
        id: "task-catalog",
        title: "整理首批商品分类",
        source: "商品维护",
        state: "done",
        priority: "normal",
      },
    ],
    runs: [],
    releases: [],
  };
}
