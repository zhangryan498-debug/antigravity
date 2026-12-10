import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Dedicated ports fail closed if busy; never attach the suite to a developer's running backend.
export default defineConfig({
  ...base,
  workers: 2,
  forbidOnly: true,
  retries: 0,
  use: { ...base.use, baseURL: "http://127.0.0.1:43178" },
  webServer: [
    {
      command: "node ../server/dist/index.js",
      url: "http://127.0.0.1:43180/api/v1/health",
      reuseExistingServer: false,
      env: {
        PORT: "43180", HOST: "127.0.0.1", SQLITE_PATH: ":memory:", DATABASE_URL: "", SHOPIFY_REAL_ENABLED: "false",
        RATE_LIMIT_PER_MINUTE: "6000", AUTH_RATE_LIMIT_PER_MINUTE: "1200",
      },
    },
    {
      command: "node node_modules/vite/bin/vite.js --mode m1-check --host 127.0.0.1 --port 43178 --strictPort",
      url: "http://127.0.0.1:43178",
      reuseExistingServer: false,
      env: { VITE_API_PROXY_TARGET: "http://127.0.0.1:43180" },
    },
  ],
});
