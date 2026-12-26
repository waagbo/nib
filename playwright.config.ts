import { defineConfig } from "@playwright/test";

const PORT = 3123;

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "*.spec.ts",
  fullyParallel: true,
  workers: 4,
  timeout: 30_000,
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure" },
  // Runs the built app, so `npm run build` comes first.
  webServer: {
    command: "node tests/e2e/server.mjs",
    url: `http://127.0.0.1:${PORT}`,
    env: { E2E_PORT: String(PORT) },
    reuseExistingServer: false,
  },
});
