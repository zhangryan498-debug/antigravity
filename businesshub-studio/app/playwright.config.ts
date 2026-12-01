import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  workers: 2,
  forbidOnly: true,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:43179",
    headless: true,
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 1000 },
  },
  webServer: [
    {
      command: "node ../scripts/test.mjs backend",
      url: "http://127.0.0.1:43181/api/v1/health",
      reuseExistingServer: false,
      env: {
        PORT: "43181",
        HOST: "127.0.0.1",
        SQLITE_PATH: ":memory:",
        DATABASE_URL: "",
        RATE_LIMIT_PER_MINUTE: "6000",
        AUTH_RATE_LIMIT_PER_MINUTE: "1200",
      },
    },
    {
      command: "node ../scripts/test.mjs frontend",
      url: "http://127.0.0.1:43179",
      reuseExistingServer: false,
    },
  ],
});
