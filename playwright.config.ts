import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT || 3100);

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  globalTeardown: './tests/e2e/teardown.ts',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', testIgnore: /phone/, use: devices['Desktop Chrome'] },
    { name: 'phone', testMatch: /phone/, use: devices['Pixel 7'] },
  ],
  webServer: {
    command: 'tsx tests/e2e/server.ts',
    url: `http://localhost:${port}/api/me`,
    env: { PORT: String(port) },
    reuseExistingServer: false,
  },
});
