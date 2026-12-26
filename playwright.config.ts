import { defineConfig, devices } from '@playwright/test';

const port = 3100;

export default defineConfig({
  testDir: 'tests/e2e',
  use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${port}` },
  webServer: {
    command: 'node tests/e2e/server.mjs',
    url: `http://localhost:${port}`,
    // Every test signs up, all from one address.
    env: { PORT: String(port), SIGNUP_LIMIT: '1000' },
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
