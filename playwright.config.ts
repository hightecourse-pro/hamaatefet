import { defineConfig, devices } from "@playwright/test";

// Local dev server by default; E2E_BASE_URL=https://hamaatefet-staging.vercel.app targets staging.
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const isLocal = baseURL.includes("localhost");

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.mjs",
  globalTeardown: "./e2e/global-teardown.mjs",
  // Staging is a free (nano) Supabase instance the team also uses by hand: long admin flows need the headroom.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: { baseURL, locale: "he-IL", trace: "on-first-retry" },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, dependencies: ["setup"], testIgnore: /auth\.setup\.ts/ },
  ],
  webServer: isLocal ? { command: "npm run dev", url: "http://localhost:3000", reuseExistingServer: true, timeout: 120_000 } : undefined,
});
