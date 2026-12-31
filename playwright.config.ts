import { defineConfig, devices } from "@playwright/test";

// Builds the demo export and serves it on a free port, so runs in other worktrees never collide or get reused.
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${process.env.E2E_SERVER_PORT}/`,
    locale: "pl-PL",
    timezoneId: "Europe/Warsaw",
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run build:buddy && node tests/e2e/serve.mjs out-buddy",
    env: { NEXT_PUBLIC_BUDDY_URL: "http://127.0.0.1:8787" },
    // Not a literal: tsconfig targets ES2017, which has no named groups.
    wait: { stdout: new RegExp("Serving on port (?<e2e_server_port>\\d+)") },
    timeout: 180_000,
  },
});
