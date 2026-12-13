import { defineConfig } from "@playwright/test";
import path from "node:path";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const baseURL = `http://127.0.0.1:${port}`;

// The E2E suite seeds its own throwaway store (never the developer's real
// data/verdicts.json): the dashboard and APIs read SENTINEL_STORE_PATH /
// SENTINEL_DECISIONS_PATH per request, and the spec writes fixtures there.
const testDataDir = path.join(__dirname, "e2e", ".test-data");
const storePath = path.join(testDataDir, "verdicts.json");
const decisionsPath = path.join(testDataDir, "decisions.jsonl");
process.env.SENTINEL_STORE_PATH = storePath;
process.env.SENTINEL_DECISIONS_PATH = decisionsPath;

export default defineConfig({
  testDir: "./e2e",
  // The spec seeds/mutates one shared store, so tests must run serially.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "list" : [["list"], ["html", { open: "never" }]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    headless: true,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: {
    command: `npm run build && npm run start -- -p ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      ...process.env,
      SENTINEL_STORE_PATH: storePath,
      SENTINEL_DECISIONS_PATH: decisionsPath,
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
