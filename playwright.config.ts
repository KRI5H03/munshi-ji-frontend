import { defineConfig, devices } from "@playwright/test";

// UI tests. LOCAL ONLY: the app and the API must be on localhost (checked in e2e/env.ts).
//   E2E_PASSWORD=… npm run test:e2e
//   … npm run test:e2e -- --grep @payments      one feature (E2E_REPEAT=3 for 3 runs each)
// Every test is tagged with its feature(s): @sales @purchases @gst @cancel @payments
// @customers @items @paging @login @daily @install @fixes @billing (new sale bill by keyboard) @password @summary. Tag new tests too.
// Uses the running `npm run dev` on :3000 (started if not running) and the API on :4000.
// Logs in as krish@example.com (E2E_EMAIL) and works in the default firm, with fake data only.
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  workers: 3,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    storageState: "e2e/.auth/session.json",
    viewport: { width: 1280, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } }],
  webServer: {
    command: "npm run dev",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
