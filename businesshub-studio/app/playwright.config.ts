import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: "http://127.0.0.1:4178",
    headless: true,
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 1000 },
  },
  webServer: [
    {
      command: "node ../server/dist/index.js",
      url: "http://127.0.0.1:4180/api/v1/health",
      reuseExistingServer: true,
      env: {
        PORT: "4180",
        HOST: "127.0.0.1",
        SQLITE_PATH: ":memory:",
      },
    },
    {
      command:
        "node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4178 --strictPort",
      url: "http://127.0.0.1:4178",
      reuseExistingServer: false,
    },
  ],
});
