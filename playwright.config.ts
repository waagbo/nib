import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  webServer: {
    // Runs the built app on a schema of its own, and drops the schema at the end.
    command: 'npx tsx e2e/server.ts',
    env: { PORT: String(port), TRUST_PROXY: 'loopback' },
    url: `http://localhost:${port}`,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
