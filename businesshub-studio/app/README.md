# BusinessHub Studio / Web

React 18 + TypeScript + Vite + Zod。使用原生 CSS 设计 tokens，无需额外 UI 服务或 API 密钥。

```bash
pnpm install --ignore-scripts
pnpm dev
pnpm build
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
```

本地开发地址通常为 http://127.0.0.1:4173 。浏览器测试自动启动/关闭临时 4178 测试服务，不影响 Harness GUI。

完整范围和后续架构见[项目说明](../README.md)。本地存储 key 为 `businesshub-studio:v1`；演示条按钮可恢复种子数据。不要存放真实客户资料、密钥或付款信息。
