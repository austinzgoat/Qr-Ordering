import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const port = 8799;

/** Runs against the production build with its own empty data file, never the one in data/. */
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  fullyParallel: true,
  use: { ...devices["iPhone 13"], browserName: "chromium", baseURL: `http://localhost:${port}`, locale: "en-GB" },
  webServer: {
    command: "npm run build && npm start",
    env: { PORT: String(port), DATA_FILE: join(tmpdir(), `qr-ordering-${process.pid}`, "tables.json") },
    url: `http://localhost:${port}/api/health`,
    timeout: 120_000,
  },
});
