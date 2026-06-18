import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright config for the PAVE Ground Station system tests.
 *
 * Closes the loop on Test Plan §5.3 (end-to-end SAR mission workflow) and
 * §6.2 T4-TX-01 (≤2 s detection→UI marker render). Specs spin up the real
 * Pave_Model TransmissionBridge in a Python child process and assert that
 * the React UI consumes its WebSocket frames. No component mocks; no
 * stubbed SimulationClient.
 *
 * Webserver: vite dev server on :5173. We let Playwright reuse an existing
 * server when running interactively (`npm run test:system:ui`) but require
 * a fresh one in CI so the test sees the same DEV bundle that exposes
 * `window.__paveMap` for the pan/zoom drift spec.
 */
export default defineConfig({
  testDir: "./tests/system",
  fullyParallel: false, // each spec spawns its own Python bridge on an ephemeral port; serializing keeps the dev server cache warm
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  timeout: 30_000,
  expect: {
    timeout: 5_000,
  },
  use: {
    // Pinned to 5193 (and started by `npm run dev:test --port 5193 --strictPort`)
    // so a stray dev server from another project on the default vite port (5173)
    // does not silently take the place of our app and serve a different bundle.
    baseURL: "http://localhost:5193",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run dev:test",
    port: 5193,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
