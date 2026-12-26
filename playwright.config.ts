import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const port = 8799;

/** Runs against the production build with its own empty data folder, never data/. All the phones here share one address, hence the higher limit. */
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  fullyParallel: true,
  use: { ...devices["iPhone 13"], browserName: "chromium", baseURL: `http://localhost:${port}`, locale: "en-GB", screenshot: "only-on-failure" },
  projects: [
    { name: "owner", testMatch: "*.setup.ts" },
    { name: "side by side", testMatch: "*.spec.ts", dependencies: ["owner"] },
    { name: "whole restaurant", testMatch: "*.last.ts", dependencies: ["side by side"] },
  ],
  webServer: {
    command: "npm run build && npm start",
    env: { PORT: String(port), REQUESTS_PER_MINUTE: "20000", DATA_DIR: join(tmpdir(), `qr-ordering-${process.pid}`) },
    url: `http://localhost:${port}/api/health`,
    timeout: 120_000,
  },
});
